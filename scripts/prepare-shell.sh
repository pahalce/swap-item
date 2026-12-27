#!/usr/bin/env bash
set -euo pipefail

echo 'if [ -n "${ZSH_VERSION:-}" ]; then setopt nonomatch; fi' >> "$CLAUDE_ENV_FILE"

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

tools="$HOME/.cache/pinned-tools"
mkdir -p "$tools"

download() (
  name="$1" archive="$2" checksums="$3" site="$4"
  work="$(mktemp -d "$tools/.download-XXXXXX")" &&
    trap 'rm -rf "$work"' EXIT &&
    cd "$work" &&
    curl --fail --fail-early --silent --show-error --location --max-time 25 \
      --remote-name-all "$site/$checksums" "$site/$archive" &&
    sha256sum --check --ignore-missing --quiet "$checksums" &&
    tar --extract --file "$archive" &&
    mv "$name" "$tools/"
)

use_pinned() {
  local label="$1" name="$2" extension="$3" checksums="$4" site="$5"
  if [ ! -d "$tools/$name" ]; then
    download "$name" "$name.$extension" "$checksums" "$site" || return
  fi
  echo "export PATH=\"$tools/$name/bin:\$PATH\"" >> "$CLAUDE_ENV_FILE"
  echo "$label を使う。"
}

if [[ "$(gh pr edit --help 2>&1)" != *--attach* ]]; then
  gh_version="2.108.0"
  arch="$(uname -m | sed 's/x86_64/amd64/; s/aarch64/arm64/')"
  use_pinned "gh $gh_version" "gh_${gh_version}_linux_$arch" tar.gz "gh_${gh_version}_checksums.txt" \
    "https://github.com/cli/cli/releases/download/v$gh_version" ||
    echo "gh $gh_version を用意できなかったので、PRに画像や動画を添付できない。"
fi

node_version="$(tr -d '[:space:]' < "$CLAUDE_PROJECT_DIR/.node-version")"
if [ "$(node --version)" != "v$node_version" ]; then
  arch="$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')"
  use_pinned "Node.js $node_version" "node-v$node_version-linux-$arch" tar.xz SHASUMS256.txt \
    "https://nodejs.org/dist/v$node_version"
fi
