#!/usr/bin/env bash
# 화면 다듬기 완료 검사. 사용: bash playbooks/design-polish/files/check-design.sh [화면경로...]
# 화면 서버가 떠 있어야 함 (BASE, 기본 http://localhost:3000, 체험 모드). 화면을 안 주면 screens.txt 전부.
set -u
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"; cd "$ROOT"
P=playbooks/design-polish
BASE=${BASE:-http://localhost:3000}
pass=0; fail=0; skip=0
ok(){ echo "통과  $1"; pass=$((pass+1)); }; no(){ echo "실패  $1"; fail=$((fail+1)); }; na(){ echo "확인못함 $1"; skip=$((skip+1)); }
SCREENS=("$@"); [ ${#SCREENS[@]} -eq 0 ] && mapfile -t SCREENS < <(grep -v '^#' $P/files/screens.txt | grep .)

pnpm -s lint:ui >/tmp/cd-ui.log 2>&1 && ok "1. 화면 규칙 자동 검사(lint:ui)" || { no "1. lint:ui"; tail -5 /tmp/cd-ui.log; }
pnpm -s lint:copy >/tmp/cd-copy.log 2>&1 && ok "2. 말과 숫자 규칙(lint:copy)" || { no "2. lint:copy"; tail -5 /tmp/cd-copy.log; }
pnpm -s typecheck >/tmp/cd-tsc.log 2>&1 && ok "3. 타입 검사" || { no "3. typecheck"; tail -5 /tmp/cd-tsc.log; }

[ -d playbooks/tools/node_modules ] || pnpm --dir playbooks/tools install --ignore-workspace >/dev/null 2>&1
if curl -s -o /dev/null "$BASE"; then
  node playbooks/tools/shoot.mjs --base "$BASE" --out $P/proof --label check "${SCREENS[@]}" >/tmp/cd-shoot.log 2>&1
  n=$(ls $P/proof/*-check-390.png $P/proof/*-check-1280.png 2>/dev/null | wc -l | tr -d ' ')
  [ "$n" -ge $(( ${#SCREENS[@]} * 2 )) ] && ok "4. 스크린샷 ${n}장 (390·1280)" || no "4. 스크린샷 ${n}장 / 필요 $(( ${#SCREENS[@]} * 2 ))"
  node -e '
    const r=require(process.argv[1]);
    const o=r.filter(x=>x.overflow), s=r.filter(x=>x.smallTargets.length), e=r.filter(x=>x.consoleErrors.length), st=r.filter(x=>x.status>=400||x.status===0), lk=r.filter(x=>(x.leak||[]).length), cl=r.filter(x=>(x.clipped||[]).length), wr=r.filter(x=>(x.wrapped||[]).length);
    const line=(ok,t,list)=>console.log((ok?"통과  ":"실패  ")+t+(ok?"":" — "+list));
    line(!o.length,"5. 390px 가로 넘침 없음",o.map(x=>x.path+"@"+x.width+" "+x.scrollWidth+"px").join(", "));
    line(!s.length,"6. 390px 44px 미만 터치 대상 0개",s.map(x=>x.path+" "+x.smallTargets.length+"개 ("+x.smallTargets.slice(0,3).join(" / ")+")").join(", "));
    line(!cl.length,"10. 숫자가 … 로 잘린 칸 0개",cl.map(x=>x.path+"@"+x.width+" "+x.clipped.join(" / ")).join(", "));
    line(!wr.length,"11. 짧은 버튼·탭 글자가 두 줄로 꺾인 곳 0개",wr.map(x=>x.path+"@"+x.width+" "+x.wrapped.join(" / ")).join(", "));
    line(!lk.length,"9. 화면에 NaN·undefined 0건",lk.map(x=>x.path+"@"+x.width+" "+x.leak.join("·")).join(", "));
    line(!e.length&&!st.length,"8. 화면 열림·콘솔 오류 0건",[...st.map(x=>x.path+" 상태 "+x.status),...e.map(x=>x.path+" "+x.consoleErrors[0])].join(", "));
  ' "$ROOT/$P/proof/report-check.json" | tee /tmp/cd-node.log
  pass=$((pass+$(grep -c '^통과' /tmp/cd-node.log))); fail=$((fail+$(grep -c '^실패' /tmp/cd-node.log)))
else
  na "4·5·6·8. 화면 서버($BASE)가 안 떠 있음 — pnpm dev 후 다시"; skip=$((skip+1))
fi

ALLOW='Auth/LoginScreen|Auth/SignupScreen|Auth/OnboardingScreen|Auth/InviteScreen|Staff|Clock|Astryx|PmButton|Button'
bad=$(grep -rlE 'variant="brand"|variant: "brand"' src/ui/pms --include=*.tsx | grep -vE "$ALLOW" || true)
[ -z "$bad" ] && ok "7. 대표 버튼(주황)은 허용 화면에만" || no "7. 대표 버튼이 허용 밖: $bad"

na "사장님 휴대폰 실물 확인"
echo "---- 통과 $pass · 실패 $fail · 확인못함 $skip"
[ "$fail" = 0 ]
