#!/usr/bin/env bash
# Prints what changed between two commits, one `name=value` per line:
#   images=<json array>  images to build (`migrate` is packages/database)
#   code=true|false      false when only docs, specs or agent settings changed, so the checks can be skipped
#   all=true|false       a shared file changed, so every package must be checked
# Without a usable base (first push, manual run) everything is selected.
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <base-sha> <head-sha>" >&2
  exit 2
fi

base_sha=$1
head_sha=$2
backends=(api payment notification)
webs=(web-user web-admin web-staff)
all=(migrate "${backends[@]}" "${webs[@]}")
images=()
run_all=false
code=true

changed() {
  grep -qE "$1" <<< "$changed_files"
}

if [[ -z "$base_sha" || "$base_sha" =~ ^0+$ ]] || ! git cat-file -e "$base_sha^{commit}" 2>/dev/null; then
  images=("${all[@]}")
  run_all=true
else
  # Three dots: only what the head adds since it left the base.
  changed_files=$(git diff --name-only --no-renames "$base_sha...$head_sha")

  if ! grep -qvE '\.md$|^(docs|openspec|\.claude|\.codex|\.agents)/' <<< "$changed_files" || [[ -z "$changed_files" ]]; then
    code=false
  elif changed '^(\.github/|\.nvmrc$|\.dockerignore$|\.oxlintrc\.json$|package\.json$|pnpm-(lock|workspace)\.yaml$|turbo\.json$|tsconfig\.[a-z]+\.json$|packages/contracts/)'; then
    images=("${all[@]}")
    run_all=true
  else
    # Every integration test runs on the shared migrations, which Turbo does not link to the services.
    if changed '^(packages/database/|apps/[^/]+/prisma/)'; then
      images+=(migrate)
      run_all=true
    fi
    if changed '^docker/'; then
      run_all=true
    fi
    # The web clients are generated from the API specs, which Turbo does not link to the web apps.
    if changed '^(openapi|apps/api/openapi)/'; then
      run_all=true
    fi
    for app in "${backends[@]}"; do
      if changed "^(apps/$app|packages/backend)/"; then images+=("$app"); fi
    done
    for app in "${webs[@]}"; do
      if changed "^(apps/$app|packages/ui|packages/web-core|openapi|apps/api/openapi)/"; then images+=("$app"); fi
    done
  fi
fi

printf 'code=%s\n' "$code"
printf 'all=%s\n' "$run_all"
printf 'images=%s\n' "$(printf '%s\n' ${images[@]+"${images[@]}"} | jq -R . | jq -sc 'map(select(length > 0))')"
