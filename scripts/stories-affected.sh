#!/usr/bin/env bash
# PRの変更がStoriesの結果に影響し得るかを true / false で出力する。
# PRのマージコミットを、比較元（1つ目の親）と一緒にチェックアウトして実行する。
set -euo pipefail

if [ "${GITHUB_EVENT_NAME:-}" != "pull_request" ]; then
  echo true
  exit 0
fi

# web/ が読み込まない場所だけを挙げる。知らない場所の変更では必ず実行する。
unrelated='^(src|e2e|tests|migrations|docs|lint)/|^[^/]+\.md$'
changed="$(git diff --name-only --no-renames HEAD^1 HEAD)"
if grep -qvE "$unrelated" <<< "$changed"; then
  echo true
else
  echo false
fi
