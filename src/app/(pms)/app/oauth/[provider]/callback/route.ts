import { NextResponse, type NextRequest } from "next/server";
import { isLiveApi } from "@/infrastructure";
import { safeAppPath } from "@/shared";
import { COOKIE, cookieOptions, serverApi } from "../../../_lib/session";
import { callbackUri, isProvider } from "../../oauth";
import { siteOrigin } from "@/app/site-origin";

/**
 * 카카오·구글에서 돌아온 곳.
 * - 이미 붙은 계정 → 로그인 쿠키를 넣고 업장 고르기(/app/session/pick)로
 * - 처음 → linkToken 을 쿠키에 두고 로그인 화면의 "휴대폰 인증" 단계로
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const go = (path: string) => NextResponse.redirect(new URL(path, siteOrigin(req)));
  const raw = req.cookies.get(COOKIE.oauth)?.value;
  let saved: { state?: string; provider?: string; next?: string } = {};
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {
    saved = {};
  }
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!isLiveApi || !isProvider(provider) || !code || !state || state !== saved.state || saved.provider !== provider) {
    const res = go("/app/login?social=fail");
    res.cookies.delete(COOKIE.oauth);
    return res;
  }
  const next = safeAppPath(saved.next, "/app");
  try {
    const r = await (await serverApi()).socialLogin(provider, { code, redirectUri: callbackUri(req, provider), state });
    if (r.linked) {
      const res = go(`/app/session/pick?next=${encodeURIComponent(next)}`);
      res.cookies.set(COOKIE.access, r.accessToken, cookieOptions(r.expiresIn - 30));
      res.cookies.set(COOKIE.refresh, r.refreshToken, cookieOptions(30 * 86_400));
      res.cookies.delete(COOKIE.oauth);
      return res;
    }
    const q = new URLSearchParams({ social: "link", next });
    if (r.nickname) q.set("nick", r.nickname.slice(0, 30));
    const res = go(`/app/login?${q}`);
    res.cookies.set(COOKIE.link, r.linkToken, cookieOptions(600));
    res.cookies.delete(COOKIE.oauth);
    return res;
  } catch {
    const res = go("/app/login?social=fail");
    res.cookies.delete(COOKIE.oauth);
    return res;
  }
}
