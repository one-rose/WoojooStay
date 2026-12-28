import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isLiveApi } from "@/infrastructure";
import { safeAppPath } from "@/shared";
import { COOKIE, cookieOptions, serverApi } from "../../../_lib/session";
import { callbackUri, isProvider } from "../../oauth";
import { siteOrigin } from "@/app/site-origin";

/** 카카오·구글 로그인 시작 — 확인값(state)을 쿠키에 두고 그 회사 로그인 화면으로 보낸다 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const next = safeAppPath(req.nextUrl.searchParams.get("next"), "/app");
  const fail = () => NextResponse.redirect(new URL("/app/login?social=fail", siteOrigin(req)));
  if (!isLiveApi || !isProvider(provider)) return fail();
  const state = randomBytes(18).toString("base64url");
  try {
    const { url } = await (await serverApi()).socialAuthorizeUrl(provider, callbackUri(req, provider), state);
    const res = NextResponse.redirect(url);
    res.cookies.set(COOKIE.oauth, JSON.stringify({ state, provider, next }), cookieOptions(600));
    return res;
  } catch {
    return fail();
  }
}
