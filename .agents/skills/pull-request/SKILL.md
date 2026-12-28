---
name: pull-request
description: PRを作る時、PRに画像を付ける時、PRのCIを見守る時に使う。
---

- 画像は `gh pr create --attach ./after.png` で付ける。`gh pr edit` と `gh pr comment` でも使える。画像をコミットしない。
- T3 Codeの `watch_pull_request` には、PRの `url` を渡す。`number` だけでは断られる。
- バグを直すPRの本文は、`.github/PULL_REQUEST_TEMPLATE/bug.md` の章立てで書く。
