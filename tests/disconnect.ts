import type { ExecutionContext } from "hono";
import { setImmediate as nextTurn } from "node:timers/promises";

export async function disconnectBeforeFirstBatch(
  db: D1Database,
  send: (db: D1Database, context: ExecutionContext) => Response | Promise<Response>,
) {
  const reached = Promise.withResolvers<null>();
  const released = Promise.withResolvers<null>();
  const keptAlive: Array<Promise<unknown>> = [];
  let invocationEnded = false;
  const runtimeDb: D1Database = {
    prepare: (sql) => db.prepare(sql),
    exec: (sql) => db.exec(sql),
    dump: () => db.dump(),
    withSession: (constraint) => db.withSession(constraint),
    async batch<T>(statements: Array<D1PreparedStatement>) {
      reached.resolve(null);
      await released.promise;
      if (invocationEnded) {
        throw new Error("The runtime canceled the request");
      }
      return db.batch<T>(statements);
    },
  };

  const abandonedResponse = send(runtimeDb, {
    waitUntil: (work) => keptAlive.push(work),
    passThroughOnException: () => {},
    props: {},
  });
  await reached.promise;
  const invocation = Promise.allSettled(keptAlive).then(() => {
    invocationEnded = true;
  });
  await nextTurn();
  released.resolve(null);
  await invocation;
  await Promise.allSettled([abandonedResponse]);
}
