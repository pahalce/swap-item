#!/usr/bin/env bash
set -euo pipefail

if [ "${GITHUB_EVENT_NAME:-}" != "pull_request" ]; then
  echo true
  exit 0
fi

not_loaded_by_web='^(src|e2e|tests|migrations|docs|lint)/|^[^/]+\.md$'
pr_base='HEAD^1'
changed="$(git diff --name-only --no-renames "$pr_base" HEAD)"
if grep -qvE "$not_loaded_by_web" <<< "$changed"; then
  echo true
else
  echo false
fi
