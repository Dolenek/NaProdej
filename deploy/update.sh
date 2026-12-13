#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
exec 9>update.lock
flock -n 9 || exit 0

export DEPLOY_PROJECT=${DEPLOY_PROJECT:-naprodej}
tunnel=${TUNNEL_CONTAINER:-cloudflared}
remote=${DEPLOY_REPO:-https://github.com/Dolenek/NaProdej.git}
compose=(docker compose -p "$DEPLOY_PROJECT" -f compose.yaml -f tunnel.yaml)

start_game() {
  REVISION="$1" "${compose[@]}" up --no-build --pull never --wait --wait-timeout 75
}

record_success() {
  printf '%s %s\n' "$1" "$2" >revisions.new
  mv revisions.new revisions
  echo "Serving $1 (previous ${2:-none})"
}

remote_revision() {
  git ls-remote --exit-code "$remote" refs/heads/deploy | cut -f1
}

discard_image() {
  docker image rm "$DEPLOY_PROJECT:$1" || echo "Could not remove $1" >&2
}

if ! docker network inspect "$DEPLOY_PROJECT" >/dev/null 2>&1; then
  docker network create "$DEPLOY_PROJECT"
fi
if ! docker network inspect -f '{{range .Containers}}{{println .Name}}{{end}}' "$DEPLOY_PROJECT" |
    grep -Fxq "$tunnel"; then
  # Preserve the existing default route of the shared Cloudflare connector.
  docker network connect --gw-priority -1 "$DEPLOY_PROJECT" "$tunnel"
fi

current='' previous=''
if [[ -f revisions ]]; then read -r current previous <revisions; fi
if [[ ${1:-} == rollback ]]; then
  [[ -n $previous ]] || { echo "No previous revision" >&2; exit 1; }
  start_game "$previous" || { start_game "$current"; exit 1; }
  record_success "$previous" "$current"
  echo "$current" >rejected
  exit 0
fi

revision=$(remote_revision)
[[ $revision =~ ^[0-9a-f]{40}$ ]]
if [[ $revision == "$current" || ( -f rejected && $revision == "$(cat rejected)" ) ]]; then
  exit 0
fi

echo "Building $revision"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git clone --quiet --single-branch --depth=1 --branch deploy "$remote" "$work"
[[ $(git -C "$work" rev-parse HEAD) == "$revision" ]] || exit 0
docker build --label "org.opencontainers.image.revision=$revision" \
  -t "$DEPLOY_PROJECT:$revision" "$work"
latest=$(remote_revision)
if [[ $revision != "$latest" ]]; then
  discard_image "$revision"
  exit 0
fi

if ! start_game "$revision"; then
  echo "Deployment failed for $revision" >&2
  if [[ -n $current ]]; then
    start_game "$current"
    echo "$revision" >rejected
    discard_image "$revision"
    echo "Restored $current" >&2
  fi
  exit 1
fi
record_success "$revision" "$current"
if [[ -n $previous && $previous != "$revision" ]]; then
  discard_image "$previous"
fi
