import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID, createHash } from "node:crypto";

import { databaseId, withLocalDatabase } from "./local-db.ts";
const target = process.argv[2];
if (target !== "--local" && target !== "--remote") {
  throw new Error("Specify --local or --remote");
}
const owner = process.argv[3] ?? randomUUID();
if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(owner)) {
  throw new Error("Expected a UUID");
}
const tokens = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
const digests = tokens.map((token) => createHash("sha256").update(token).digest("hex"));
const rows = digests.map((digest) => `('${digest}','${owner}')`);
const sql = `INSERT INTO invitations(digest,owner) VALUES ${rows.join(",")}`;
if (target === "--local") {
  await withLocalDatabase(async (db) => {
    await db.prepare(sql).run();
  });
} else {
  execFileSync("cf", ["d1", "query", databaseId, "--sql", sql], { stdio: "inherit" });
}
process.stdout.write(
  `利用者ID: ${owner}\nChatGPT用パス: /mcp/${tokens[0]}\n失効用ID: ${digests[0]}\nMuse用Bearerキー: ${tokens[1]}\n失効用ID: ${digests[1]}\n`,
);
