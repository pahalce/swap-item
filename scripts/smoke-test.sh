#!/usr/bin/env bash
set -euo pipefail

base_url="$1"

fetch() {
  curl --silent --show-error --retry 5 --retry-delay 5 --retry-all-errors "$@"
}

expect_body() {
  local path="$1" expected="$2" body
  body="$(fetch --fail "$base_url$path")"
  if ! grep -qF "$expected" <<< "$body"; then
    echo "$path does not contain: $expected" >&2
    exit 1
  fi
}

expect_response() {
  local expected="$1" actual
  shift
  actual="$(fetch --output /dev/null --write-out '%{http_code} %{redirect_url}' "$@")"
  if [[ "$actual" != $expected ]]; then
    echo "${*: -1} answered: ${actual%%\?*}" >&2
    exit 1
  fi
}

expect_body /health '"database":"ok"'
expect_body /login 'Googleでログイン'
expect_body /.well-known/oauth-protected-resource/mcp "\"resource\":\"$base_url/mcp\""
expect_response '401 ' --request POST "$base_url/mcp"
expect_response '303 https://accounts.google.com/*' "$base_url/login/google"
