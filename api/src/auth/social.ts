import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/**
 * 소셜 로그인 — 인가 코드(code)를 서버에서 토큰으로 바꾸고 회원 정보를 받는다 (키는 API 서버에만).
 * 우주밸리 api/src/auth/social.ts 와 같은 코드 — 공통 계정이라 두 서비스가 같은 회원번호를 받아야 한다
 * (카카오·네이버는 앱마다 회원번호가 다를 수 있어 두 서비스가 같은 앱 키를 쓴다).
 * 애플은 개인 키(.p8)를 받은 뒤에 붙인다.
 */
export type SocialProviderId = 'kakao' | 'naver' | 'google';
export const SOCIAL_PROVIDERS: SocialProviderId[] = ['kakao', 'naver', 'google'];

export interface SocialProfile {
  providerId: string;
  email: string | null;
  nickname: string | null;
}

export abstract class SocialAuth {
  /** 키가 있는 제공자만 */
  abstract enabled(): SocialProviderId[];
  abstract authorizeUrl(p: SocialProviderId, redirectUri: string, state: string): string | null;
  /** 코드 → 회원 정보. 실패하면 null */
  abstract exchange(
    p: SocialProviderId,
    code: string,
    redirectUri: string,
    state: string,
  ): Promise<SocialProfile | null>;
}

const form = (o: Record<string, string>) => new URLSearchParams(o).toString();

@Injectable()
export class HttpSocialAuth extends SocialAuth {
  private readonly log = new Logger('소셜 로그인');
  constructor(private readonly config: ConfigService<Env, true>) {
    super();
  }

  private keys(p: SocialProviderId) {
    const c = this.config;
    if (p === 'kakao')
      return {
        id: c.get('KAKAO_REST_API_KEY', { infer: true }),
        secret: c.get('KAKAO_CLIENT_SECRET', { infer: true }),
      };
    if (p === 'naver')
      return { id: c.get('NAVER_CLIENT_ID', { infer: true }), secret: c.get('NAVER_CLIENT_SECRET', { infer: true }) };
    return { id: c.get('GOOGLE_CLIENT_ID', { infer: true }), secret: c.get('GOOGLE_CLIENT_SECRET', { infer: true }) };
  }

  enabled(): SocialProviderId[] {
    return SOCIAL_PROVIDERS.filter((p) => {
      const k = this.keys(p);
      return p === 'kakao' ? !!k.id : !!k.id && !!k.secret;
    });
  }

  authorizeUrl(p: SocialProviderId, redirectUri: string, state: string): string | null {
    const { id } = this.keys(p);
    if (!id || !this.enabled().includes(p)) return null;
    const base = {
      kakao: 'https://kauth.kakao.com/oauth/authorize',
      naver: 'https://nid.naver.com/oauth2.0/authorize',
      google: 'https://accounts.google.com/o/oauth2/v2/auth',
    }[p];
    const q: Record<string, string> = { response_type: 'code', client_id: id, redirect_uri: redirectUri, state };
    if (p === 'google') q.scope = 'openid email profile';
    return `${base}?${new URLSearchParams(q)}`;
  }

  async exchange(p: SocialProviderId, code: string, redirectUri: string, state: string): Promise<SocialProfile | null> {
    const { id, secret } = this.keys(p);
    if (!id) return null;
    try {
      const tokenUrl = {
        kakao: 'https://kauth.kakao.com/oauth/token',
        naver: 'https://nid.naver.com/oauth2.0/token',
        google: 'https://oauth2.googleapis.com/token',
      }[p];
      const body: Record<string, string> = {
        grant_type: 'authorization_code',
        client_id: id,
        redirect_uri: redirectUri,
        code,
      };
      if (secret) body.client_secret = secret;
      if (p === 'naver') body.state = state;
      const t = await fetch(tokenUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body: form(body),
        signal: AbortSignal.timeout(8000),
      });
      const token = ((await t.json()) as { access_token?: string }).access_token;
      if (!t.ok || !token) {
        this.log.warn(`${p} 코드 교환 실패 ${t.status}`);
        return null;
      }
      const meUrl = {
        kakao: 'https://kapi.kakao.com/v2/user/me',
        naver: 'https://openapi.naver.com/v1/nid/me',
        google: 'https://openidconnect.googleapis.com/v1/userinfo',
      }[p];
      const me = (await (
        await fetch(meUrl, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) })
      ).json()) as Record<string, any>;
      if (p === 'kakao')
        return {
          providerId: String(me.id),
          email: me.kakao_account?.email ?? null,
          nickname: me.properties?.nickname ?? me.kakao_account?.profile?.nickname ?? null,
        };
      if (p === 'naver')
        return {
          providerId: String(me.response?.id),
          email: me.response?.email ?? null,
          nickname: me.response?.nickname ?? me.response?.name ?? null,
        };
      // 구글: 확인된 이메일만
      return {
        providerId: String(me.sub),
        email: me.email_verified ? (me.email ?? null) : null,
        nickname: me.name ?? null,
      };
    } catch (e) {
      this.log.warn(`${p} 오류: ${(e as Error).message}`);
      return null;
    }
  }
}
