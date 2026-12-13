import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SocialAuth, type SocialProfile, type SocialProviderId } from '../src/auth/social.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

/** 카카오 대신 — 코드 글자 그대로 회원번호로 */
class FakeSocial extends SocialAuth {
  enabled(): SocialProviderId[] {
    return ['kakao', 'naver', 'google'];
  }
  authorizeUrl(p: SocialProviderId, redirectUri: string, state: string) {
    return `https://example.test/${p}?redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`;
  }
  async exchange(_p: SocialProviderId, code: string): Promise<SocialProfile | null> {
    return code === 'bad' ? null : { providerId: code, email: `${code}@example.com`, nickname: `별명${code}` };
  }
}

describe('공통 계정 — 소셜 로그인을 휴대폰 번호 계정에 붙이기 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  const api = (path: string) => `/api/v1${path}`;
  const redirectUri = 'http://localhost:3000/app/oauth/kakao';

  /** 같은 번호로 1분 안에 다시 받을 수 있게 (문자 한도는 hardening 에서 따로 확인) */
  const cooldownPast = (phone: string) =>
    prisma.phoneVerification.updateMany({
      where: { phone: phone.replace(/\D/g, '') },
      data: { createdAt: new Date(Date.now() - 61_000) },
    });

  async function verified(phone: string) {
    await cooldownPast(phone);
    const sent = await http.post(api('/auth/phone/send-code')).send({ phone, purpose: 'link' }).expect(200);
    const v = await http
      .post(api('/auth/phone/verify'))
      .send({ phone, purpose: 'link', code: sent.body.devCode })
      .expect(200);
    return v.body.verificationToken as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SocialAuth)
      .useClass(FakeSocial)
      .compile();
    app = setupApp(moduleRef.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('켜진 소셜 로그인 목록과 로그인 주소 — 돌아올 주소는 우리 화면만', async () => {
    const p = await http.get(api('/auth/social/providers')).expect(200);
    expect(p.body).toEqual(['kakao', 'naver', 'google']);
    await http.get(api('/auth/social/kakao/authorize-url')).query({ redirectUri, state: 'state-1234' }).expect(200);
    await http
      .get(api('/auth/social/kakao/authorize-url'))
      .query({ redirectUri: 'https://evil.test/app/oauth/kakao', state: 'state-1234' })
      .expect(400);
  });

  it('처음 쓰는 소셜 → 휴대폰 인증 → 새 계정(비밀번호 없음), 다음부터는 바로 로그인', async () => {
    const first = await http
      .post(api('/auth/social/kakao'))
      .send({ code: 'k-100', redirectUri, state: 'state-1234' })
      .expect(200);
    expect(first.body.linked).toBe(false);

    // 새 계정은 약관 동의가 필요
    const token = await verified('010-7000-0001');
    await http
      .post(api('/auth/social/link'))
      .send({ linkToken: first.body.linkToken, verificationToken: token })
      .expect(400);

    const token2 = await verified('010-7000-0001');
    const linked = await http
      .post(api('/auth/social/link'))
      .send({
        linkToken: first.body.linkToken,
        verificationToken: token2,
        agreements: { terms: true, privacy: true, marketing: false },
      })
      .expect(200);
    expect(linked.body.user).toMatchObject({ phone: '01070000001', name: '별명k-100' });
    expect(linked.body.accessToken).toBeTruthy();

    // 비밀번호가 없으니 번호+비밀번호 로그인은 안 됨 (같은 안내)
    await http.post(api('/auth/login')).send({ phone: '010-7000-0001', password: 'woojoo1234' }).expect(401);

    const again = await http
      .post(api('/auth/social/kakao'))
      .send({ code: 'k-100', redirectUri, state: 'state-1234' })
      .expect(200);
    expect(again.body.linked).toBe(true);
    expect(again.body.user.id).toBe(linked.body.user.id);

    // 비밀번호 찾기로 비밀번호를 만들면 번호 로그인도 된다
    await cooldownPast('010-7000-0001');
    const sent = await http.post(api('/auth/phone/send-code')).send({ phone: '010-7000-0001', purpose: 'reset' });
    const v = await http
      .post(api('/auth/phone/verify'))
      .send({ phone: '010-7000-0001', purpose: 'reset', code: sent.body.devCode })
      .expect(200);
    await http
      .post(api('/auth/password/reset'))
      .send({ verificationToken: v.body.verificationToken, password: 'woojoo1234' })
      .expect(200);
    await http.post(api('/auth/login')).send({ phone: '010-7000-0001', password: 'woojoo1234' }).expect(200);
  });

  it('이미 있는 번호 계정에 다른 소셜을 붙이고, 남의 계정에 붙은 소셜은 거절', async () => {
    const naver = await http
      .post(api('/auth/social/naver'))
      .send({ code: 'n-200', redirectUri, state: 'state-1234' })
      .expect(200);
    const linked = await http
      .post(api('/auth/social/link'))
      .send({ linkToken: naver.body.linkToken, verificationToken: await verified('010-7000-0001') })
      .expect(200);
    expect(linked.body.user.phone).toBe('01070000001');

    // 같은 네이버 계정을 다른 번호에 붙이려 하면 거절
    await http
      .post(api('/auth/social/link'))
      .send({
        linkToken: naver.body.linkToken,
        verificationToken: await verified('010-7000-0002'),
        agreements: { terms: true, privacy: true, marketing: false },
      })
      .expect(409);
  });

  it('linkToken 없이 · 코드 교환 실패는 거절', async () => {
    await http
      .post(api('/auth/social/link'))
      .send({ linkToken: 'nope', verificationToken: await verified('010-7000-0003') })
      .expect(401);
    await http.post(api('/auth/social/kakao')).send({ code: 'bad', redirectUri, state: 'state-1234' }).expect(401);
  });
});
