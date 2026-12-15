# ADR — Google ログインと MCP の読み取り認可

## 決定

人の認証には Google OpenID Connect と oauth4webapi を使う。署名済み ID トークンの issuer・audience・nonce・有効期限を確認し、Google の固定 JWKS で RS256 署名を検証する。識別子はこの発行者の sub と内部 owner の組で、メールアドレスや表示名を照合に使わない。Google のアクセストークンは保存しない。

MCP クライアントは固定 HTTPS URL `/oauth/mcp` を使う。Workers OAuth Provider がクライアント登録、PKCE、認可コード、トークン発行と audience 検証を担当する。Worker は登録可能な HTTPS redirect URI を運営の完全一致リストに制限する。クライアント名は本人性を保証しないので、同意画面には client ID と戻り先を表示する。同意後、Google の認証を改めて行う。Google と MCP の state、PKCE verifier、クライアント ID はそれぞれ独立している。

D1 に Web セッションのダイジェスト、ユーザーとクライアントごとの許可世代を保存する。MCP は認証済み owner の inventory 関数だけを参照する。旧キー用の操作集合、書き込み、提案への回答を渡さない。Web は同じ owner を既存の在庫照会に渡す。Web ログアウトは Web セッションを終了し、接続解除は選んだクライアントの世代を無効にする。再接続では新しい世代を発行する。

プロトコル記録の保存にはライブラリ指定の Workers KV を採用した。KV の反映遅延や直前の refresh token を受理するライブラリ仕様があるため、各 API 読み取りとトークン交換時に D1 の世代を確認する。検証済みコード・refresh token のダイジェストは D1 の一意制約で一度だけ消費する。重複を検知すると該当世代を無効にする。失敗で応答が失われた場合は再接続になる。access token は5分、refresh は24時間、Web セッションは30分、Google フローは5分で期限切れになる。

## 既存アカウント

既存ユーザーは従来の鍵で Web にログインし、「自分の商品」から Google を連携する。コールバック時に旧セッションの有効性・owner を D1 の同一トランザクションで照合し、出品と提案の owner を維持する。sub・owner とも一意とし、衝突なら停止する。独立した Google の初回ログインは新規 owner を作成する。先に別アカウントを作った場合の統合は、両者の本人確認を伴う別途レビューの対象とする。旧キーを保持したまま段階的に移行できる。今回の SQL はテーブルと索引の追加のみ。

## 有効化とロールバック

通常の本番・ステージング設定では新経路は無効。別途承認された有効化には、対象環境専用の OAUTH_KV、正準 HTTPS origin の AUTH_ORIGIN、空白区切りの MCP_REDIRECT_URIS、GOOGLE_CLIENT_ID、Worker secret の GOOGLE_CLIENT_SECRET と追加スキーマが必要。Google 側の正確なコールバックは AUTH_ORIGIN に `/items/auth/callback` を付ける。プレビューと本番で namespace、Google クライアント、origin を共有しない。

ブラウザのコールバック URL には短命コードと state が現れる。永続キー・access token・refresh token は接続 URL に含めない。Worker の OAuth エラーログはステータスとエラー種別のみ。公開前にエッジ、分析、トレースでクエリ・Cookie・Authorization・リクエスト本文を記録しない設定を確認する。既存の鍵入り URL は旧経路固有の残存リスク。ロールバックは旧 Worker へ戻し、追加テーブルは保持する。復旧中も旧キー経路を利用できる。Google のみで作ったアカウントは新 Worker 復帰までログインできない。再有効化時に過去の許可を復活させるかは別途判断する。

## クライアント確認の範囲

ChatGPT の対応 Web 画面でのコネクター設定と、Android で既存プラグインを呼ぶ操作は別の確認項目。Muse の個人カスタムコネクターによるブラウザ OAuth と、審査済みコネクターの配布も別項目。いずれも実機・実サービス未検証。対応 redirect URI を推測して登録しない。

再現手順は CI の build 後に `node --test tests/oauth-worker.mjs`。ビルド済み Worker、ローカルの D1 と KV、テスト中だけ生成する署名鍵・ID・商品を使い、すべての外部 fetch をテストの発行者に限定する。複数リージョン間の KV 伝播や実際のログ収集はこのテストの対象外。

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [MCP Authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) · [Workers OAuth Provider](https://github.com/cloudflare/workers-oauth-provider)
