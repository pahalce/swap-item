import { createServer, request } from "node:http";
import { connect } from "node:net";
import type { Socket } from "node:net";

const reachable = new Set(["api.anthropic.com:443", "registry.npmjs.org:443", "nodejs.org:443"]);
const throughParentProxy = new Set(["nodejs.org:443"]);

function join(left: Socket, right: Socket) {
  left.pipe(right).pipe(left);
  left.on("error", () => right.destroy());
  right.on("error", () => left.destroy());
}

export function openEgress(socketPath: string, onRefused: (target: string) => void) {
  const server = createServer((_, response) => response.writeHead(405).end());
  server.on("connect", ({ url: target = "" }, client: Socket) => {
    if (!reachable.has(target)) {
      onRefused(target);
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    const established = (upstream: Socket) => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      join(client, upstream);
    };
    const parent = process.env["HTTPS_PROXY"];
    if (parent !== undefined && throughParentProxy.has(target)) {
      const { hostname, port } = new URL(parent);
      request({ host: hostname, port, method: "CONNECT", path: target })
        .on("connect", (_, upstream: Socket) => established(upstream))
        .on("error", () => client.destroy())
        .end();
      return;
    }
    const [host = "", port] = target.split(":");
    const upstream = connect(Number(port), host, () => established(upstream));
    upstream.on("error", () => client.destroy());
  });
  return new Promise<() => void>((resolve) => {
    server.listen(socketPath, () =>
      resolve(() => {
        server.close();
        server.closeAllConnections();
      }),
    );
  });
}
