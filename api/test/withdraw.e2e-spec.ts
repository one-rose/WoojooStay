import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { isValidBizNo } from '../src/common/utils/biz-no.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

/** 회원 탈퇴 — 휴대폰 010-8820-xxxx, 사업자번호 앞자리 82x 만 쓴다 */
function validBizNo(prefix: string): string {
  for (let d = 0; d <= 9; d++) if (isValidBizNo(prefix + d)) return prefix + d;
  throw new Error('no');
}

describe('회원 탈퇴 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  const api = (p: string) => `/api/v1${p}`;

  async function signup(phone: string, name: string) {
    const sent = await http.post(api('/auth/phone/send-code')).send({ phone, purpose: 'signup' }).expect(200);
    const v = await http
      .post(api('/auth/phone/verify'))
      .send({ phone, purpose: 'signup', code: sent.body.devCode })
      .expect(200);
    const res = await http
      .post(api('/auth/signup'))
      .send({
        verificationToken: v.body.verificationToken,
        name,
        password: 'woojoo1234',
        agreements: { terms: true, privacy: true, marketing: false },
      })
      .expect(201);
    return { auth: { Authorization: `Bearer ${res.body.accessToken}` }, id: res.body.user.id as string };
  }

  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(m.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  it('혼자 사장님인 업장이 있으면 거절, 확인 글자·비밀번호가 틀려도 거절, 매니저는 탈퇴하면 계정만 지워지고 업장은 남는다', async () => {
    const owner = await signup('010-8820-0001', '탈퇴 사장');
    const p = await http
      .post(api('/properties'))
      .set(owner.auth)
      .send({
        name: '탈퇴 호텔',
        type: 'HOTEL',
        address: '세종',
        rooms: 10,
        bizNo: validBizNo('821100110'),
        ownerName: '탈퇴 사장',
      })
      .expect(201);
    const pid = p.body.id as string;

    await http
      .post(api('/auth/withdraw'))
      .set(owner.auth)
      .send({ confirm: '탈퇴', password: 'woojoo1234' })
      .expect(409);
    await http
      .post(api('/auth/withdraw'))
      .set(owner.auth)
      .send({ confirm: '탈퇴해', password: 'woojoo1234' })
      .expect(400);

    const mgr = await signup('010-8820-0002', '탈퇴 매니저');
    await prisma.membership.create({ data: { userId: mgr.id, propertyId: pid, role: 'MANAGER' } });
    await http.post(api('/auth/withdraw')).set(mgr.auth).send({ confirm: '탈퇴', password: 'wrong-pass1' }).expect(401);
    await http.post(api('/auth/withdraw')).set(mgr.auth).send({ confirm: '탈퇴', password: 'woojoo1234' }).expect(204);

    expect(await prisma.user.findUnique({ where: { id: mgr.id } })).toBeNull();
    expect(await prisma.membership.count({ where: { userId: mgr.id } })).toBe(0);
    expect(await prisma.property.findUnique({ where: { id: pid } })).not.toBeNull();
    // 지운 계정의 토큰은 더 못 쓴다
    await http
      .get(api('/auth/me'))
      .set(mgr.auth)
      .expect((r) => expect([401, 404]).toContain(r.status));
    // 번호가 비어 같은 번호로 다시 가입할 수 있다
    expect(await prisma.user.findUnique({ where: { phone: '01088200002' } })).toBeNull();
  });
});
