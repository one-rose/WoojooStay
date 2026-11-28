# 화면 디자인 다듬기

## 목적

화면 하나를 사장님 화면 규칙 10가지와 디자인 v5 에 맞게, 배치는 크게 흔들지 않고 다듬는다.

## 언제 쓰는지

- "○○ 화면 디자인 다듬어 줘" / "AI로 만든 티가 나" / "휴대폰에서 이상하게 보여"
- "화면 점검해" / "디자인 신경 써서 업그레이드해"

## 입력 (위치)

- 화면 규칙: `docs/PMS-UI-RULES.md` (10가지) — 자동 검사 `scripts/lint-ui-rules.mjs`
- 현재 디자인 기준: `docs/PMS-DESIGN-V5.md` (토스 회색 바탕 · 흰 카드 20px · 3D 아이콘). v3 의 대표 버튼(주황) 쓰는 곳 목록은 `docs/PMS-DESIGN-V3.md`
- 말과 숫자 규칙: `scripts/lint-copy.mjs`
- 토큰: `src/ui/pms/**/pms-tokens.css` — 색은 여기서만 정한다
- 기준 앱: 토스, 여기어때·야놀자 사장님 앱 (사장님 지정)
- 스크린샷 도구: `../tools/shoot.mjs` (설치: `pnpm --dir playbooks/tools install --ignore-workspace`)

## 순서

1. 대상 화면 경로를 정한다. "전부"면 `files/screens.txt` 순서대로 하나씩.
2. 체험 모드로 띄우고 (`PMS_API_URL= pnpm dev` — `.env.local` 에 주소가 있어도 빈 값으로 덮어야 함) `playbooks/tools/shoot.mjs` 로 390px·1280px 스크린샷을 찍는다 → `proof/<화면>-before-*.png`.
3. 스크린샷을 직접 본다. 아래 "결정" 표로 고칠 것을 적는다 (최대 7개 — 그 이상이면 재설계라 사장님께 묻는다).
4. 토큰·공용 부품부터 고친다. 화면 CSS 에 새 색·새 둥글기를 직접 쓰지 않는다.
5. 다시 찍는다 → `proof/<화면>-after-*.png`. 전후를 나란히 본다.
6. `files/check-design.sh <화면경로>` 를 돌린다. 실패는 고치고 다시.
7. 보고: 고친 것 한 줄씩 · 검사 결과 · 확인 못 한 것(사장님 휴대폰 실물).

## 결정 (X면 Y)

- 랜딩(`src/app/[locale]`, `src/ui/sections`, `src/ui/styles/tokens.css`)이면 → 건드리지 않는다 (사장님 지시).
- 색이 #hex·rgb 이면 → oklch 로. 정당한 예외만 `/* ui-ok: 이유 */`.
- 테두리가 회색 단색이면 → `var(--pm-line*)` (반투명).
- 둥근 칸 안에 둥근 칸이면 → 안쪽 = 바깥 − 여백 (`.pm-nest`).
- 대표 버튼(주황)은 로그인·가입 마지막·출근·온보딩 마지막에만. 그 밖은 주 버튼(거의 검정).
- 같은 카드 안에 버튼 강조가 둘이면 → 하나만 강조.
- 휴대폰에서 가로로 넘치면 → 표는 카드 목록으로, 버튼 줄은 줄바꿈. 화면 전체 가로 스크롤 금지.
- 누르는 것은 44px 이상.
- 영어 대문자 꼬리표, 반짝이 아이콘, 빛 번짐 배경, 옆 색 막대 → 넣지 않는다 (v2·v5 에서 뺀 것).
- 금액·개수는 잘리면 안 된다 → 칸이 좁으면 글자를 줄인다(컨테이너 단위 cqi), 그래도 안 되면 줄바꿈. "…" 는 이름·주소 같은 글자에만.
- 숫자는 tabular-nums. 지어낸 숫자 금지 — 체험 모드 예시값은 시드에 있는 값만.

## 완료의 정의 (증명) — `files/check-design.sh`

1. `pnpm lint:ui` 통과 (규칙 2·3·4·9)
2. `pnpm lint:copy` 통과
3. `pnpm typecheck` 통과
4. 390px·1280px 전후 스크린샷 4장이 `proof/` 에 있음
5. 390px 에서 가로 넘침 없음: `document.documentElement.scrollWidth <= 390` (shoot.mjs 가 기록)
6. 390px 에서 44px 미만 터치 대상 0개 (shoot.mjs 가 a·button·[role=button]·input 크기 기록)
7. 대표 버튼(`brand` 변형) 쓰인 파일이 허용 목록(로그인·가입·출근·온보딩) 밖에 0개
8. 화면 콘솔 오류 0건 (shoot.mjs 가 기록)
9. 화면에 새어 나온 `NaN` · `undefined` · `[object Object]` 0건 (shoot.mjs 가 기록)
10. 금액·개수가 "…" 로 잘린 칸 0개 (390 · 1280 둘 다)
    확인 못 하는 것: 실제 휴대폰에서의 느낌 → 보고에 "사장님 휴대폰 확인 필요"로 적는다.
    첫 실행에서 3개 이상 실패하면 땜질하지 말고 원인 단계를 먼저 말한다.

## 예외 사례

- 출근 QR 인쇄는 순수 흑백 그대로.
- sticky 두 개(사이드바·위쪽 바)는 홀마크가 오탐 — 그대로.
- 업장 이름·상품명 영어 대문자(RAINBOW HOTEL, WOOJOO ORBIT)는 고유명사 — 그대로.
