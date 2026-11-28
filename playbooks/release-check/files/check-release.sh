#!/usr/bin/env bash
# 커밋·배포 전 점검. 사용: bash playbooks/release-check/files/check-release.sh
# e2e 는 TEST_DATABASE_URL(기본 postgresql://postgres@localhost:5433/uzustay_test) 의 DB 가 있어야 함
set -u
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"; cd "$ROOT"
pass=0; fail=0; skip=0
ok(){ echo "통과  $1"; pass=$((pass+1)); }; no(){ echo "실패  $1"; fail=$((fail+1)); }; na(){ echo "확인못함 $1"; skip=$((skip+1)); }
run(){ local t="$1"; shift; "$@" >/tmp/rc.log 2>&1 && ok "$t" || { no "$t"; tail -6 /tmp/rc.log; }; }

run "1. 웹 pnpm check" pnpm -s check
# Next.js 16.4.1 은 보안 취약점 경고로 첫 빌드를 일부러 멈춘다 (같은 명령을 다시 하면 진행) — 경고는 따로 보고
if pnpm -s build >/tmp/rc-build.log 2>&1; then ok "2. 웹 pnpm build"
elif grep -q SecurityFatalError /tmp/rc-build.log && pnpm -s build >/tmp/rc-build.log 2>&1; then
  ok "2. 웹 pnpm build (두 번째에 통과)"; echo "경고  Next.js 보안 취약점 알림 — 결정 필요 14번(Next.js 업그레이드)"
else no "2. 웹 pnpm build"; tail -6 /tmp/rc-build.log; fi
run "3. api pnpm check" pnpm -s --dir api check
run "4. api 단위 테스트" pnpm -s --dir api test
DB=${TEST_DATABASE_URL:-postgresql://postgres@localhost:5433/uzustay_test}
if psql "$DB" -c 'select 1' >/dev/null 2>&1; then run "5. api e2e" pnpm -s --dir api test:e2e; else na "5. api e2e — 테스트 DB 없음 ($DB)"; fi

CHANGED=$( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | sort -u)
envs=$(echo "$CHANGED" | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' || true)
keys=$(echo "$CHANGED" | grep . | xargs -r grep -lE 'sk-ant-[A-Za-z0-9]{8}|AKIA[0-9A-Z]{12}|-----BEGIN [A-Z ]*PRIVATE KEY' 2>/dev/null || true)
[ -z "$envs$keys" ] && ok "6. 비밀 흔적 0건" || no "6. 비밀 흔적: $envs $keys"
land=$(echo "$CHANGED" | grep -E '^src/(app/\[locale\]|ui/sections|ui/styles)/' || true)
[ -z "$land" ] && ok "7. 지시 없는 랜딩 변경 0건" || no "7. 랜딩 파일 바뀜 (사장님 지시 있었는지 확인): $(echo $land | head -c 200)"
BASE_REF=$(git rev-parse --verify -q origin/main >/dev/null && echo origin/main || echo HEAD~1)
dels=$( (git diff --name-only --diff-filter=D "$BASE_REF" HEAD; git diff --name-only --diff-filter=D) | sort -u | grep -vxF -f <(printf '%s\n' ${ALLOW_DELETE:-}) || true)
[ -z "$dels" ] && ok "8. 지운 파일 0개 ($BASE_REF 이후)" || no "8. 지운 파일 있음 — 일부러 지운 거면 ALLOW_DELETE 로: $(echo $dels | head -c 200)"
echo "---- 통과 $pass · 실패 $fail · 확인못함 $skip"
[ "$fail" = 0 ]
