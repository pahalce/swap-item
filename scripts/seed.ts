// 交換相手のダミーの品（scripts/partners.ts）をstagingのD1へ投入する。本番のD1には投入できない。
// 何度実行しても同じ状態に戻る（品は上書きし、関係する未回答の提案は無効にする）。
// ローカルでは pnpm local が同じ品を投入する。
import { execFileSync } from "node:child_process";

import { ENVIRONMENTS } from "../environments.ts";
import { partnerCount, partnerStatements } from "./partners.ts";

const { database, origin } = ENVIRONMENTS.staging;

if (process.argv[2] !== "--staging") {
  throw new Error("Specify --staging");
}

execFileSync(
  "cf",
  ["d1", "query", database.id, "--quiet", "--batch", JSON.stringify(partnerStatements(origin))],
  { stdio: ["ignore", "ignore", "inherit"] },
);

process.stdout.write(`交換相手のダミーの品を${partnerCount}件投入しました（staging）。
AIの案内で動画を撮影して次のように登録すると、次の定期探索（15分ごと）で提案が届きます。
- 2人: 「本」のタグの品を登録し、希望条件を「カメラ」にする
- 3人: 「ゲーム」のタグの品を登録し、希望条件を「双眼鏡」にする
- 検索: 「ギター」や「お湯を沸かせるもの」を検索し、本やゲームの品の個別候補に追加する
`);
