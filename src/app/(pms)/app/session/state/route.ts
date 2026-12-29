import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE } from "../../_lib/session";

/**
 * 로그인했는지만 알려 준다 — 소개 화면(정적)의 머리글이 "로그인" 대신 "관리 화면으로 · 로그아웃"을 보이려고 묻는다.
 * 토큰 값은 내보내지 않는다. 액세스가 끝났어도 리프레시가 있으면 로그인한 것으로 본다(들어가면 갱신된다).
 */
export async function GET() {
  const jar = await cookies();
  const signedIn = Boolean(jar.get(COOKIE.access)?.value || jar.get(COOKIE.refresh)?.value);
  return NextResponse.json({ signedIn }, { headers: { "cache-control": "no-store" } });
}
