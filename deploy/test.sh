#!/usr/bin/env bash
# Exercise real Compose replacements in a disposable project, never the live tunnel.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
export DEPLOY_PROJECT="naprodej-test-$(basename "$tmp" | tr -dc 'a-z0-9')"
export TUNNEL_CONTAINER="$DEPLOY_PROJECT-proxy"
export DEPLOY_REPO="file://$tmp/repo"
game="$DEPLOY_PROJECT-game-1"
cleanup() {
  docker rm -f "$game" "$TUNNEL_CONTAINER" >/dev/null 2>&1 || true
  docker network rm "$DEPLOY_PROJECT" >/dev/null 2>&1 || true
  docker image ls "$DEPLOY_PROJECT" --format '{{.Repository}}:{{.Tag}}' |
    xargs -r docker image rm >/dev/null
  rm -rf -- "$tmp"
}
trap cleanup EXIT
cp compose.yaml deploy/{tunnel.yaml,update.sh} "$tmp/"
docker run -d --name "$TUNNEL_CONTAINER" busybox:1.37 sleep 600
git init -q -b deploy "$tmp/repo"
cd "$tmp/repo"
commit_fixture() {
  git add Dockerfile
  git -c user.email=test@example.com -c user.name=Test commit -qm "$1"
  git rev-parse HEAD
}
running() {
  docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' "$game"
}
cat >Dockerfile <<'EOF'
FROM busybox:1.37
RUN echo ok > /healthz
HEALTHCHECK --interval=1s --timeout=2s --retries=2 CMD wget -qO- http://127.0.0.1:3000/healthz
CMD ["httpd", "-f", "-p", "3000", "-h", "/"]
EOF
first=$(commit_fixture initial)
bash ../update.sh
[[ $(running) == "$DEPLOY_PROJECT:$first healthy" ]]
[[ -z $(docker port "$game") ]]
[[ $(docker exec "$TUNNEL_CONTAINER" wget -qO- http://naprodej:3000/healthz) == ok ]]
container=$(docker inspect -f '{{.Id}}' "$game")

echo 'RUN false' >>Dockerfile
commit_fixture broken-build
if bash ../update.sh; then exit 1; fi
[[ $(docker inspect -f '{{.Id}}' "$game") == "$container" ]]

sed -i 's/RUN false/RUN rm \/healthz/' Dockerfile
bad=$(commit_fixture unhealthy)
if bash ../update.sh; then exit 1; fi
[[ $(cat ../rejected) == "$bad" && $(running) == "$DEPLOY_PROJECT:$first healthy" ]]
bash ../update.sh

sed -i 's/RUN rm \/healthz/RUN echo updated > \/index.html/' Dockerfile
second=$(commit_fixture update)
bash ../update.sh
[[ $(running) == "$DEPLOY_PROJECT:$second healthy" ]]
bash ../update.sh rollback
bash ../update.sh
[[ $(running) == "$DEPLOY_PROJECT:$first healthy" ]]
echo "Deployment and rollback checks passed"
