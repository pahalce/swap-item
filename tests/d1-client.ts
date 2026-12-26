import { Agent, request } from "node:http";

/**
 * Miniflare内のD1へ、1回の実行を1往復で届けるクライアント。
 *
 * `Miniflare#getD1Database()`のプロキシは`prepare`と`bind`のたびにNodeのスレッドを止めて
 * workerdの応答を待つため、1クエリに約5msかかる。ここではSQLと引数をNode側にためておき、
 * 実行する時だけWorkerへ送る。SQLを実行するのは、どちらもWorkerにバインドした本物のD1である。
 */

type Method = "all" | "run" | "first" | "raw" | "batch";
interface Query {
  readonly sql: string;
  readonly params: ReadonlyArray<unknown>;
}

/** Miniflareで動かすWorker。受け取ったSQLをD1のバインディングでそのまま実行する。 */
export const D1_WORKER = `export default {
  async fetch(request, env) {
    const { method, queries, args } = await request.json();
    try {
      const statements = queries.map(({ sql, params }) => {
        const statement = env.DB.prepare(sql);
        return params.length > 0 ? statement.bind(...params) : statement;
      });
      const value = method === "batch"
        ? await env.DB.batch(statements)
        : await statements[0][method](...args);
      return Response.json({ value });
    } catch (error) {
      return Response.json({ error: error.message });
    }
  },
};`;

export function connectD1(url: string) {
  const agent = new Agent({ keepAlive: true });

  async function execute<T>(
    method: Method,
    statements: Array<Query>,
    args: Array<unknown> = [],
  ): Promise<T> {
    const text = await post(url, agent, JSON.stringify({ method, queries: statements, args }));
    // 行の型はD1の型定義と同じく呼び出し側が指定する。
    // oxlint-disable-next-line typescript/no-unsafe-assignment
    const reply: { value: T } | { error: string } = JSON.parse(text);
    if ("error" in reply) {
      throw new Error(reply.error);
    }
    return reply.value;
  }

  const queries = new WeakMap<D1PreparedStatement, Query>();

  class Statement implements D1PreparedStatement {
    readonly query: Query;
    constructor(query: Query) {
      this.query = query;
      queries.set(this, query);
    }
    bind(...params: Array<unknown>): D1PreparedStatement {
      params.forEach(assertBindable);
      return new Statement({ sql: this.query.sql, params });
    }
    first<T>(column?: string) {
      return execute<T | null>("first", [this.query], column === undefined ? [] : [column]);
    }
    all<T>() {
      return execute<D1Result<T>>("all", [this.query]);
    }
    run<T>() {
      return execute<D1Result<T>>("run", [this.query]);
    }
    raw<T>(options: { columnNames: true }): Promise<[Array<string>, ...Array<T>]>;
    raw<T>(options?: { columnNames?: false }): Promise<Array<T>>;
    raw(options?: { columnNames?: boolean }) {
      return execute("raw", [this.query], options === undefined ? [] : [options]);
    }
  }

  const database: D1Database = {
    prepare: (sql) => new Statement({ sql, params: [] }),
    batch: <T>(statements: Array<D1PreparedStatement>) =>
      execute<Array<D1Result<T>>>(
        "batch",
        statements.map((statement) => {
          const query = queries.get(statement);
          if (query === undefined) {
            throw new TypeError("batch accepts statements prepared by the same database only");
          }
          return query;
        }),
      ),
    exec: unsupported("exec"),
    dump: unsupported("dump"),
    withSession: unsupported("withSession"),
  };

  return {
    database,
    close: () => {
      agent.destroy();
    },
  };
}

function unsupported(method: string) {
  return () => {
    throw new Error(`Test D1 does not support ${method}() yet; add it to tests/d1-client.ts`);
  };
}

/** JSONにすると別の値へ変わる引数を、D1と同じく送る前に拒否する。 */
function assertBindable(value: unknown) {
  const supported =
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value));
  if (!supported) {
    throw new TypeError(`Test D1 cannot bind a value of type '${typeof value}'`);
  }
}

function post(url: string, agent: Agent, body: string) {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const outgoing = request(url, { method: "POST", agent }, (response) => {
    let text = "";
    response.setEncoding("utf8");
    response.on("data", (chunk: string) => {
      text += chunk;
    });
    response.on("error", reject);
    response.on("end", () => {
      if (response.statusCode === 200) {
        resolve(text);
      } else {
        reject(new Error(`Test D1 worker failed: ${text}`));
      }
    });
  });
  outgoing.on("error", reject);
  outgoing.end(body);
  return promise;
}
