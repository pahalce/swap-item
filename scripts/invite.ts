import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { parseArgs } from "node:util";

import { ENVIRONMENTS } from "../environments.ts";
import { INVITATION_LIFETIME_MS } from "../src/modules/onboarding/domain.ts";
import { withLocalBindings } from "./local/bindings.ts";

const USAGE = `使い方:
  pnpm invite --local                              ローカルD1に新しい利用者の招待URLを発行
  pnpm invite --staging                            stgに新しい利用者の招待URLを発行
  pnpm invite --production                         本番に新しい利用者の招待URLを発行
  pnpm invite --staging --reinvite <利用者ID>      既存の利用者に招待URLを再発行（品物と提案を引き継ぐ）

利用者IDは招待した人ごとに自動で作られる内部ID（UUID）です。発行時に表示されるので、誰に渡したかと一緒に控えてください。
`;

const { values } = parseArgs({
  options: {
    local: { type: "boolean" },
    staging: { type: "boolean" },
    production: { type: "boolean" },
    reinvite: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});
const targets = (["local", "staging", "production"] as const).filter((name) => values[name]);
const target = targets[0];
if (values.help || targets.length !== 1 || !target) {
  process.stdout.write(USAGE);
  process.exit(values.help ? 0 : 1);
}
const owner = values.reinvite ?? randomUUID();
if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(owner)) {
  process.stderr.write(`利用者IDはUUIDで指定してください: ${owner}\n`);
  process.exit(1);
}

const code = randomBytes(32).toString("hex");
const digest = createHash("sha256").update(code).digest("hex");
const expiresAt = Date.now() + INVITATION_LIFETIME_MS;
const sql = `INSERT INTO onboardings(digest,owner,expires_at) VALUES ('${digest}','${owner}',${expiresAt})`;
let origin: string;
if (target === "local") {
  await withLocalBindings(async ({ DB }) => {
    await DB.prepare(sql).run();
  });
  origin = "<pnpm devのURL>";
} else {
  const environment = ENVIRONMENTS[target];
  execFileSync("cf", ["d1", "query", environment.database.id, "--sql", sql, "--quiet"], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  origin = environment.origin;
}
process.stdout.write(
  `${values.reinvite ? "既存の利用者に招待URLを再発行しました" : "新しい利用者の招待URLを発行しました"}（${target}）

招待URL:   ${origin}/welcome/${code}
有効期限:  ${new Date(expiresAt).toLocaleString("ja-JP")}（1回限り）
利用者ID:  ${owner}
  → 誰に渡したかと一緒に控えてください。鍵の漏えい時に全鍵を失効し、--reinvite で再発行するときに使います。
取り消し用ID: ${digest}
  → 未使用のまま招待を取り消すときに使います。
`,
);
