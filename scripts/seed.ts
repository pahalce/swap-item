// 商品マッチングを手早く試すための検証用データを、ローカルまたはstagingのD1へ投入する。
// 本番のD1には投入できない。何度実行しても同じ状態に戻る（品は上書きし、関係する未回答の提案は無効にする）。
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

import { normalize, normalizeCriteria } from "../src/modules/item/domain.ts";
import { withLocalDatabase } from "./local-db.ts";

const stagingDatabaseId = "8023eb3b-fe2d-4ca7-b606-79c2f57c68c7";

const target = process.argv[2];
if (target !== "--local" && target !== "--staging") {
  throw new Error("Specify --local or --staging");
}

// 検証者（招待キーを発行する利用者）と、キーを持たないダミーの利用者。IDは固定にして再実行で上書きする。
const tester = "5eed0000-0000-4000-8000-000000000001";
const owners = {
  camera: "5eed0000-0000-4000-8000-0000000000a1",
  binoculars: "5eed0000-0000-4000-8000-0000000000b1",
  kettle: "5eed0000-0000-4000-8000-0000000000c1",
  guitar: "5eed0000-0000-4000-8000-0000000000d1",
  burner: "5eed0000-0000-4000-8000-0000000000e1",
};

type Seed = {
  id: string;
  owner: string;
  description: string;
  tags: Array<string>;
  criteria: Array<Array<string>>;
};

const seeds: Array<Seed> = [
  // 2人の循環: 文庫本 ⇄ フィルムカメラ
  {
    id: "5eed1000-0000-4000-8000-000000000001",
    owner: tester,
    description: "文庫本10冊セット（ミステリー中心）",
    tags: ["本", "文庫本", "小説"],
    criteria: [["カメラ"]],
  },
  {
    id: "5eed1000-0000-4000-8000-0000000000a1",
    owner: owners.camera,
    description: "フィルムカメラ。動作確認済みの美品",
    tags: ["カメラ", "フィルムカメラ", "美品"],
    criteria: [["本"]],
  },
  // 3人の循環: ボードゲーム → ケトル → 双眼鏡 → ボードゲーム
  {
    id: "5eed1000-0000-4000-8000-000000000002",
    owner: tester,
    description: "2〜4人用のボードゲーム",
    tags: ["ボードゲーム", "ゲーム"],
    criteria: [["双眼鏡"]],
  },
  {
    id: "5eed1000-0000-4000-8000-0000000000b1",
    owner: owners.binoculars,
    description: "8倍の双眼鏡。バードウォッチング向け",
    tags: ["双眼鏡", "アウトドア"],
    criteria: [["ケトル"]],
  },
  {
    id: "5eed1000-0000-4000-8000-0000000000c1",
    owner: owners.kettle,
    description: "キャンプ用のステンレスケトル",
    tags: ["ケトル", "アウトドア", "キャンプ"],
    criteria: [["ゲーム"]],
  },
  // 検索と個別候補で成立させる品。どちらも検証者の品を受け取りたいが、検証者の希望条件には合わない。
  {
    id: "5eed1000-0000-4000-8000-0000000000d1",
    owner: owners.guitar,
    description: "アコースティックギター。弦は張り替え済み",
    tags: ["ギター", "楽器"],
    criteria: [["本"]],
  },
  {
    id: "5eed1000-0000-4000-8000-0000000000e1",
    owner: owners.burner,
    description: "登山用のガスバーナー。お湯を沸かせる",
    tags: ["バーナー", "アウトドア", "キャンプ"],
    criteria: [["ゲーム"]],
  },
];

type Statement = { sql: string; params: Array<string> };
const ids = JSON.stringify(seeds.map((seed) => seed.id));
const testerItems = JSON.stringify(
  seeds.flatMap((seed) => (seed.owner === tester ? [seed.id] : [])),
);
const statements: Array<Statement> = [
  // 前回の実行で作られた未回答の提案と、検証者の個別候補を片付ける。
  {
    sql: `UPDATE proposals SET status='cancelled' WHERE status='pending'
      AND id IN (SELECT proposal FROM participants WHERE give IN (SELECT value FROM json_each(?)))`,
    params: [ids],
  },
  {
    sql: "DELETE FROM interests WHERE give IN (SELECT value FROM json_each(?))",
    params: [testerItems],
  },
  ...seeds.map((seed) => {
    const tags = normalize(seed.tags);
    const searchText = [seed.description, ...tags].join(" ").normalize("NFKC").toLowerCase();
    // revisionを上げ、同じ循環でも次の探索で改めて提案されるようにする。
    return {
      sql: `INSERT INTO items(id,owner,description,tags,criteria,search_text) VALUES (?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,description=excluded.description,photo=NULL,
          tags=excluded.tags,criteria=excluded.criteria,search_text=excluded.search_text,
          exchanged=0,revision=items.revision+1`,
      params: [
        seed.id,
        seed.owner,
        seed.description,
        JSON.stringify(tags),
        JSON.stringify(normalizeCriteria(seed.criteria)),
        searchText,
      ],
    };
  }),
  // 次の定期探索が途中からではなく先頭から調べるようにする。
  { sql: "DELETE FROM search_progress", params: [] },
];

// 検証者に2つ、成立まで確かめられるよう2人の循環の相手役に1つ鍵を発行する。
const keys = [tester, tester, owners.camera].map((owner) => {
  const token = randomBytes(32).toString("hex");
  return { owner, token, digest: createHash("sha256").update(token).digest("hex") };
});
statements.push(
  ...keys.map(({ owner, digest }) => ({
    sql: "INSERT INTO invitations(digest,owner) VALUES (?,?)",
    params: [digest, owner],
  })),
);
const [chatgpt, muse, partner] = keys;
if (!chatgpt || !muse || !partner) {
  throw new Error("Missing key");
}

if (target === "--local") {
  await withLocalDatabase(async (db) => {
    await db.batch(statements.map(({ sql, params }) => db.prepare(sql).bind(...params)));
  });
} else {
  execFileSync(
    "cf",
    ["d1", "query", stagingDatabaseId, "--quiet", "--batch", JSON.stringify(statements)],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}

// ローカルの接続先はpnpm devが表示するURLに読み替える。
const host = target === "--local" ? "" : "https://swap-item-stg.peaceee-programming.workers.dev";
process.stdout.write(`検証用データを投入しました（${target.slice(2)}）。
利用者ID: ${tester}
ChatGPT用パス: ${host}/mcp/${chatgpt.token}
失効用ID: ${chatgpt.digest}
Muse用Bearerキー: ${muse.token}
失効用ID: ${muse.digest}

フィルムカメラの持ち主（相手役）
利用者ID: ${partner.owner}
Bearerキー: ${partner.token}
失効用ID: ${partner.digest}

次の定期探索（15分ごと、ローカルでは pnpm match:local）で、この利用者に2件の提案が届きます。
- 2人: 文庫本10冊セット ⇄ フィルムカメラ
- 3人: ボードゲーム → ケトルの持ち主 / ケトル → 双眼鏡の持ち主 / 双眼鏡 → あなた
2人の提案は相手役の鍵でも承認すると成立（accepted）します。
「ギター」や「お湯を沸かせるもの」を検索して個別候補に追加すると、さらに循環が見つかります。
`);
