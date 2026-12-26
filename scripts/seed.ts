// 商品マッチングを手早く試すための検証用データを、ローカルまたはstagingのD1へ投入する。
// 本番のD1には投入できない。何度実行しても同じ状態に戻る（品は上書きし、関係する未回答の提案は無効にする）。
import { execFileSync } from "node:child_process";
import { parse } from "valibot";

import { ENVIRONMENTS } from "../environments.ts";
import { normalize, searchText, tags as itemTags, toCriteria } from "../src/modules/item/domain.ts";
import { withLocalDatabase } from "./local-db.ts";

const stagingDatabaseId = ENVIRONMENTS.staging.database.id;

const target = process.argv[2];
if (target !== "--local" && target !== "--staging") {
  throw new Error("Specify --local or --staging");
}

// 交換相手を想定したダミーの利用者。Googleアカウントは持たない。IDは固定にして再実行で上書きする。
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
  photo: string;
  tags: Array<string>;
  criteria: Array<Array<string>>;
};

const seeds: Array<Seed> = [
  // ダミー同士では循環しない。「本」や「ゲーム」の品を登録すると循環が完成する。
  // 2人の循環: 本を渡してカメラを受け取る
  {
    id: "5eed1000-0000-4000-8000-0000000000a1",
    owner: owners.camera,
    photo: "/seed/camera.jpg",
    description: "フィルムカメラ。動作確認済みの美品",
    tags: ["カメラ", "フィルムカメラ", "美品"],
    criteria: [["本"]],
  },
  // 3人の循環: ゲームをケトルの持ち主へ、ケトルを双眼鏡の持ち主へ、双眼鏡を自分へ
  {
    id: "5eed1000-0000-4000-8000-0000000000b1",
    owner: owners.binoculars,
    photo: "/seed/binoculars.jpg",
    description: "8倍の双眼鏡。バードウォッチング向け",
    tags: ["双眼鏡", "アウトドア"],
    criteria: [["ケトル"]],
  },
  {
    id: "5eed1000-0000-4000-8000-0000000000c1",
    owner: owners.kettle,
    photo: "/seed/kettle.jpg",
    description: "キャンプ用のステンレスケトル",
    tags: ["ケトル", "アウトドア", "キャンプ"],
    criteria: [["ゲーム"]],
  },
  // 検索して個別候補に追加すると循環する品。本やゲームを受け取りたい。
  {
    id: "5eed1000-0000-4000-8000-0000000000d1",
    owner: owners.guitar,
    photo: "/seed/guitar.jpg",
    description: "アコースティックギター。弦は張り替え済み",
    tags: ["ギター", "楽器"],
    criteria: [["本"]],
  },
  {
    id: "5eed1000-0000-4000-8000-0000000000e1",
    owner: owners.burner,
    photo: "/seed/burner.jpg",
    description: "登山用のガスバーナー。お湯を沸かせる",
    tags: ["バーナー", "アウトドア", "キャンプ"],
    criteria: [["ゲーム"]],
  },
];

type Statement = { sql: string; params: Array<string> };
const statements: Array<Statement> = [
  // 前回の実行後に作られた、ダミーの品を含む未回答の提案を無効にする。
  {
    sql: `UPDATE proposals SET status='cancelled' WHERE status='pending'
      AND id IN (SELECT proposal FROM participants WHERE give IN (SELECT value FROM json_each(?)))`,
    params: [JSON.stringify(seeds.map((seed) => seed.id))],
  },
  ...seeds.map((seed) => {
    const tags = parse(itemTags, normalize(seed.tags));
    const criteria = toCriteria(seed.criteria);
    if (!criteria.ok) {
      throw new Error(`${seed.id}: ${criteria.error}`);
    }
    // revisionを上げ、同じ循環でも次の探索で改めて提案されるようにする。
    return {
      sql: `INSERT INTO items(id,owner,description,photo,tags,criteria,search_text) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,description=excluded.description,photo=excluded.photo,
          tags=excluded.tags,criteria=excluded.criteria,search_text=excluded.search_text,
          exchanged=0,revision=items.revision+1`,
      params: [
        seed.id,
        seed.owner,
        seed.description,
        target === "--local" ? seed.photo : new URL(seed.photo, ENVIRONMENTS.staging.origin).href,
        JSON.stringify(tags),
        JSON.stringify(criteria.value),
        searchText(seed.description, tags, null),
      ],
    };
  }),
  // 次の定期探索が途中からではなく先頭から調べるようにする。
  { sql: "DELETE FROM search_progress", params: [] },
];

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

process.stdout.write(`交換相手のダミーの品を${seeds.length}件投入しました（${target.slice(2)}）。
AIの案内で動画を撮影して次のように登録すると、次の定期探索（15分ごと、ローカルでは pnpm match:local）で提案が届きます。
- 2人: 「本」のタグの品を登録し、希望条件を「カメラ」にする
- 3人: 「ゲーム」のタグの品を登録し、希望条件を「双眼鏡」にする
- 検索: 「ギター」や「お湯を沸かせるもの」を検索し、本やゲームの品の個別候補に追加する
`);
