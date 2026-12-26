import { spawn } from "node:child_process";
import { connect, createServer } from "node:net";

const [socketPath = "", command = "", ...args] = process.argv.slice(2);

const server = createServer((client) => {
  const upstream = connect(socketPath);
  client.pipe(upstream).pipe(client);
  client.on("error", () => upstream.destroy());
  upstream.on("error", () => client.destroy());
});

server.listen(3128, "127.0.0.1", () => {
  spawn(command, args, { stdio: "inherit" }).on("exit", (code) => process.exit(code ?? 1));
});
