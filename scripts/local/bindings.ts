import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { ENVIRONMENTS } from "../../environments.ts";

// `pnpm dev` runs the production config (cloudflare.config.ts), so the production
// names address the local D1 and R2 that the dev server persists here.
const { database, photosBucket } = ENVIRONMENTS.production;
export const STATE_DIRECTORY = ".cloudflare/state";

type Bucket = Awaited<ReturnType<Miniflare["getR2Bucket"]>>;
type Bindings = {
  DB: D1Database;
  PHOTOS: Pick<Bucket, "head" | "get" | "delete"> & {
    put: (
      key: string,
      body: ReadableStream,
      options: { httpMetadata: { contentType: string } },
    ) => ReturnType<Bucket["put"]>;
  };
};

// Open the bindings of the local Worker from Node, sharing the dev server's data.
export async function withLocalBindings(run: (env: Bindings) => Promise<void>) {
  const mf = new Miniflare({
    ...convertV4MiniflareOptions({
      modules: true,
      script: "export default {};",
      compatibilityDate: "2026-12-08",
      d1Databases: { DB: database.id },
      r2Buckets: { PHOTOS: photosBucket },
    }),
    resourcePersistencePath: STATE_DIRECTORY + "/v3",
  });
  try {
    const bucket = await mf.getR2Bucket("PHOTOS");
    await run({
      DB: await mf.getD1Database("DB"),
      PHOTOS: {
        head: bucket.head.bind(bucket),
        get: bucket.get.bind(bucket),
        delete: bucket.delete.bind(bucket),
        // A Node stream loses its known length on the way to Miniflare, which R2 requires.
        put: async (key, body, options) =>
          bucket.put(key, await new Response(body).arrayBuffer(), options),
      },
    });
  } finally {
    await mf.dispose();
  }
}
