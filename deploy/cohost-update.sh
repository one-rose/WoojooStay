#!/usr/bin/env bash
# 우주스테이 새 코드 받아서 다시 띄우기 — 우주밸리와 같은 서버에 함께 올린 경우.
# GitHub Actions(.github/workflows/deploy.yml)가 push 때 서버에서 부른다. 손으로 돌려도 된다.
# 실행 설정(compose · .env · stay.env)은 ~/uzuValley/deploy 에 있고, 여기서는 우주스테이 것(stay-*)만 다시 띄운다.
# 새 커밋이 없으면 아무것도 안 한다.
set -euo pipefail
cd "$(dirname "$0")/.."

exec 9>/tmp/uzustay-update.lock
flock -n 9 || exit 0

git fetch -q origin
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse '@{u}')
[ "$LOCAL" = "$REMOTE" ] && [ "${1:-}" != "--force" ] && exit 0

echo "$(date '+%F %T') 우주스테이 새 코드 ${LOCAL:0:7} → ${REMOTE:0:7}"
git merge -q --ff-only '@{u}'
cd "${VALLEY_DEPLOY:-$HOME/uzuValley/deploy}"
docker compose up -d --build stay-db stay-api stay-web
docker image prune -f >/dev/null
echo "$(date '+%F %T') 우주스테이 반영 끝"
