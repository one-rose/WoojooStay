import type { NextRequest } from "next/server";

/** 켤 수 있는 소셜 로그인 — 키는 API 서버에 있고, 화면은 주소만 받는다 */
export const OAUTH_PROVIDERS = ["kakao", "google", "naver"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];
export const isProvider = (p: string): p is OAuthProvider => (OAUTH_PROVIDERS as readonly string[]).includes(p);

/** 이 화면의 바깥 주소 (프록시·Vercel 뒤에서도) */
export function siteOrigin(req: NextRequest): string {
  const env = process.env.SITE_ORIGIN?.replace(/\/$/, "");
  if (env) return env;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export const callbackUri = (req: NextRequest, p: string) => `${siteOrigin(req)}/app/oauth/${p}/callback`;
