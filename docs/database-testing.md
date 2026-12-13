# データベーステスト

D1を使うテストでは`tests/d1.ts`の`setupTestD1()`を使い、モックではなくMiniflareのD1に対して実行する。

`@cloudflare/vitest-pool-workers`は、Vite+が同梱するVitest 5に未対応のため使っていない。
