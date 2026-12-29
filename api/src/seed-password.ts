/**
 * 예시(테스트) 계정 비밀번호.
 * 개발: 기본 woojoo1234. 운영 서버(production)에서는 저장소에 적힌 값을 쓰지 않도록
 * SEED_PASSWORD(8자 이상)를 꼭 넣어야 한다 — 공개 주소에 누구나 아는 비밀번호로 계정이 생기지 않게.
 */
const DEV_PASSWORD = 'woojoo1234';

export const isProd = process.env.NODE_ENV === 'production';

function pick(): string {
  const v = process.env.SEED_PASSWORD?.trim();
  if (v) {
    if (v.length < 8) throw new Error('SEED_PASSWORD 는 8자 이상으로 넣어 주세요.');
    return v;
  }
  if (isProd) throw new Error('운영 서버에서는 SEED_PASSWORD 를 넣고 실행해 주세요. 예: -e SEED_PASSWORD=...');
  return DEV_PASSWORD;
}

export const SEED_PASSWORD = pick();
/** 화면에 찍을 때 — 운영에서는 비밀번호를 로그에 남기지 않는다 */
export const SHOWN_PASSWORD = process.env.SEED_PASSWORD ? '(SEED_PASSWORD 로 넣은 비밀번호)' : DEV_PASSWORD;
