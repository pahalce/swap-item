#!/usr/bin/env bash
set -euo pipefail

echo 'if [ -n "${ZSH_VERSION:-}" ]; then setopt nonomatch; fi' >> "$CLAUDE_ENV_FILE"

version="$(tr -d '[:space:]' < "$CLAUDE_PROJECT_DIR/.node-version")"
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ] || [ "$(node --version)" = "v$version" ]; then
  exit 0
fi

name="node-v$version-linux-$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')"
home="$HOME/.cache/pinned-node"
if [ ! -x "$home/$name/bin/node" ]; then
  mkdir -p "$home"
  curl --fail --silent --show-error --location "https://nodejs.org/dist/v$version/$name.tar.xz" |
    tar --extract --xz --directory "$home"
fi
echo "export PATH=\"$home/$name/bin:\$PATH\"" >> "$CLAUDE_ENV_FILE"
echo "Node.js $version を使う。"
