#!/usr/bin/env bash
# Fails when generated files under the given paths differ from what is committed, new files included.
# Usage: assert-committed.sh <command that regenerates them> <path>...
set -euo pipefail

command=${1:?usage: assert-committed.sh <command> <path>...}
shift

if [[ -n "$(git status --porcelain -- "$@")" ]]; then
  git status --short -- "$@"
  git --no-pager diff -- "$@" | head -n 200
  echo "::error::Generated files are out of date. Run \`$command\` and commit the result."
  exit 1
fi
