# データベーステスト

D1を使うテストでは`tests/d1.ts`の`setupTestD1()`を使い、モックではなくMiniflareのD1に対して実行する。

`@cloudflare/vitest-pool-workers`は、Vite+が同梱するVitest 5に未対応のため使っていない。

SQLは`tests/d1-client.ts`から、Miniflareで動く小さなWorkerを通して実行する。Miniflareの`getD1Database()`は`prepare`と`bind`のたびにNodeを止めて応答を待ち、1クエリに約5msかかるため使わない。`exec()`など未対応の操作を呼ぶとエラーになるので、必要になったら`tests/d1-client.ts`に追加する。

テストファイルは並列に、同じファイルのテストは順番に実行される。MCPのテストは`tests/mcp.ts`の`setupMcp()`を使い、機能ごとに`src/mcp.*.test.ts`へ分ける。1ファイルに集めると、その実行時間がテスト全体の下限になる。

テストファイルごとの分離は無効にしている（`vite.config.ts`の`test.isolate`）。偽の時刻やモックなどグローバルな状態を変えたテストは、終了時に必ず戻す。
