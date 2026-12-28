import type { NextRequest } from "next/server";
import { siteOrigin } from "@/app/site-origin";

/** 켤 수 있는 소셜 로그인 — 키는 API 서버에 있고, 화면은 주소만 받는다 */
export const OAUTH_PROVIDERS = ["kakao", "google", "naver"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];
export const isProvider = (p: string): p is OAuthProvider => (OAUTH_PROVIDERS as readonly string[]).includes(p);

export const callbackUri = (req: NextRequest, p: string) => `${siteOrigin(req)}/app/oauth/${p}/callback`;
