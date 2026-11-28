# 커밋·배포 전 점검

## 목적

고친 것을 커밋(또는 배포)해도 되는지, 증거로 확인한다.

## 언제 쓰는지

- "커밋해" / "배포 전에 점검해" / "올려도 돼?" / 밤샘 작업 한 묶음을 끝낼 때

## 입력

- 웹: 저장소 루트 (`pnpm check`, `pnpm build`)
- API: `api/` (`pnpm check`, `pnpm test`, `pnpm test:e2e` — e2e 는 PostgreSQL 필요)
- 배포: `deploy/` (Lightsail docker compose), 웹 체험판은 Vercel `woojoostay`

## 순서

1. `git status` 로 바뀐 파일을 본다. 랜딩 파일이 바뀌었으면 사장님 지시가 있었는지 확인한다.
2. `files/check-release.sh` 를 돌린다.
3. 실패를 고치고 다시 돌린다.
4. 커밋 메시지: 무엇을 왜 — 한국어, 첫 줄 50자 안.
5. 마이그레이션이 새로 생겼으면 보고에 이름을 적는다.
6. 보고 끝에 배포 명령(푸시 · 서버 반영 순서)을 붙인다 — 사장님 기본 요청.

## 결정 (X면 Y)

- 복사본(클라우드·VM)에서 작업했으면 → `git commit -a` 금지, 바꾼 파일만 `git add <경로>`. 복사본에 빠진 파일이 "지움"으로 잡힌다.

- 빌드가 `SecurityFatalError`(Next.js 보안 취약점 알림)로 멈추면 → 같은 명령을 한 번 더(검사 스크립트가 자동으로). 보고에 "Next.js 업그레이드 필요 — 결정 필요 14번"을 적는다. 업그레이드는 사장님 결정 전에는 하지 않는다.
- e2e 가 DB 가 없어 못 돌면 → "확인 못 함"으로 적고 통과로 치지 않는다.
- 마이그레이션이 있으면 → 배포 명령에 `pnpm db:migrate` 단계를 넣는다.
- `.env`·키가 바뀐 파일에 있으면 → 커밋하지 않는다.
- 랜딩 파일이 지시 없이 바뀌었으면 → 되돌린다.

## 완료의 정의 — `files/check-release.sh`

1. 웹 `pnpm check` 통과
2. 웹 `pnpm build` 통과
3. api `pnpm check` 통과
4. api 단위 테스트 통과
5. api e2e 통과 (DB 없으면 "확인 못 함")
6. 커밋 대상에 `.env` 0개, 키 모양 문자열 0건
7. 지시 없는 랜딩 변경 0건 (`src/app/[locale]`, `src/ui/sections`, `src/ui/styles`)
8. 지운 파일 0개 (origin/main 이후) — 일부러 지운 것만 `ALLOW_DELETE="경로 …"` 로 허용

## 배포 명령 (보고에 붙일 것)

```bash
git push origin main
# 서버 (Lightsail)
ssh <서버> 'cd ~/uzuStay && git pull && cd deploy && docker compose build && docker compose run --rm api pnpm db:migrate && docker compose up -d'
```
