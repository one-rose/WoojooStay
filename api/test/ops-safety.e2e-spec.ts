import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createAdminUser } from '../src/admin/admin-auth.service.js';
import { AppModule } from '../src/app.module.js';
import { ErrorRecorder } from '../src/common/errors/error-recorder.js';
import { totpCode } from '../src/common/utils/totp.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

/** 운영 안전장치 — 휴대폰 010-8830-xxxx, 운영자 아이디 ops-safe-* 만 쓴다 */
describe('운영 안전장치 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  const api = (p: string) => `/api/v1${p}`;
  const PW = 'Office1234!x';

  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(m.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
    await prisma.adminUser.deleteMany({ where: { loginId: { startsWith: 'ops-safe-' } } });
    await prisma.user.deleteMany({ where: { phone: { startsWith: '0108830' } } });
    await prisma.smsMessage.deleteMany({});
  });
  afterAll(async () => {
    await prisma.smsMessage.deleteMany({});
    await app.close();
  });

  it('보안 헤더가 붙고 서버 정보(X-Powered-By)는 숨긴다', async () => {
    const r = await http.get('/health');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });

  it('운영자: 5번 틀리면 잠기고, 2단계 인증을 켜면 코드 없이 못 들어온다', async () => {
    await createAdminUser(prisma, { loginId: 'ops-safe-a', name: '잠금', password: PW });
    for (let i = 0; i < 5; i++)
      await http.post(api('/admin/auth/login')).send({ loginId: 'ops-safe-a', password: 'Wrong1234!x' }).expect(401);
    const locked = await http.post(api('/admin/auth/login')).send({ loginId: 'ops-safe-a', password: PW }).expect(429);
    expect(locked.body.errorCode).toBe('ADMIN_LOCKED');

    await createAdminUser(prisma, { loginId: 'ops-safe-b', name: '인증', password: PW });
    const login = await http.post(api('/admin/auth/login')).send({ loginId: 'ops-safe-b', password: PW }).expect(200);
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };
    expect(login.body.admin.otpEnabled).toBe(false);
    const setup = await http.post(api('/admin/auth/otp/setup')).set(auth).expect(200);
    expect(setup.body.url).toContain('otpauth://totp/');
    await http.post(api('/admin/auth/otp/enable')).set(auth).send({ code: '000000' }).expect(400);
    const on = await http
      .post(api('/admin/auth/otp/enable'))
      .set(auth)
      .send({ code: totpCode(setup.body.secret) })
      .expect(200);
    expect(on.body.otpEnabled).toBe(true);
    // 저장된 비밀값은 암호화돼 있다
    const row = await prisma.adminUser.findUniqueOrThrow({ where: { loginId: 'ops-safe-b' } });
    expect(row.otpSecret).not.toContain(setup.body.secret);

    const need = await http.post(api('/admin/auth/login')).send({ loginId: 'ops-safe-b', password: PW }).expect(401);
    expect(need.body.errorCode).toBe('OTP_REQUIRED');
    await http
      .post(api('/admin/auth/login'))
      .send({
        loginId: 'ops-safe-b',
        password: PW,
        otp: '123456' === totpCode(setup.body.secret) ? '654321' : '123456',
      })
      .expect(400);
    await http
      .post(api('/admin/auth/login'))
      .send({ loginId: 'ops-safe-b', password: PW, otp: totpCode(setup.body.secret) })
      .expect(200);
  });

  it('회원: 비밀번호를 10번 틀리면 15분 잠기고, 비밀번호를 바꾸면 풀린다', async () => {
    const phone = '010-8830-0001';
    const sent = await http.post(api('/auth/phone/send-code')).send({ phone, purpose: 'signup' }).expect(200);
    const v = await http
      .post(api('/auth/phone/verify'))
      .send({ phone, purpose: 'signup', code: sent.body.devCode })
      .expect(200);
    await http
      .post(api('/auth/signup'))
      .send({
        verificationToken: v.body.verificationToken,
        name: '잠금 회원',
        password: 'woojoo1234',
        agreements: { terms: true, privacy: true, marketing: false },
      })
      .expect(201);
    for (let i = 0; i < 10; i++)
      await http.post(api('/auth/login')).send({ phone, password: 'wrongpass1' }).expect(401);
    const locked = await http.post(api('/auth/login')).send({ phone, password: 'woojoo1234' }).expect(429);
    expect(locked.body.errorCode).toBe('LOGIN_LOCKED');
    await prisma.user.update({ where: { phone: '01088300001' }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    await http.post(api('/auth/login')).send({ phone, password: 'woojoo1234' }).expect(200);
  });

  it('문자: 보낸 기록이 남고(끝 4자리만), 전체 한도의 80%를 넘으면 인증번호만 나간다', async () => {
    await http.post(api('/auth/phone/send-code')).send({ phone: '010-8830-0002', purpose: 'signup' }).expect(200);
    const one = await prisma.smsMessage.findFirstOrThrow({ where: { phoneTail: '0002' } });
    expect(one).toMatchObject({ kind: 'VERIFY', channel: 'LOG', status: 'SENT' });

    // 오늘 400건(기본 한도 500의 80%)을 보낸 것으로 채운다
    await prisma.smsMessage.createMany({
      data: Array.from({ length: 400 }, () => ({ kind: 'INVITE', channel: 'LOG', phoneTail: '9999', status: 'SENT' })),
    });
    await http.post(api('/auth/phone/send-code')).send({ phone: '010-8830-0003', purpose: 'signup' }).expect(200);

    const admin = await createAdminUser(prisma, { loginId: 'ops-safe-c', name: '문자', password: PW });
    const t = await http.post(api('/admin/auth/login')).send({ loginId: admin.loginId, password: PW }).expect(200);
    const auth = { Authorization: `Bearer ${t.body.accessToken}` };
    const log = await http.get(api('/admin/sms?days=1')).set(auth).expect(200);
    expect(log.body.today).toMatchObject({ limit: 500, reserveFrom: 400 });
    expect(log.body.today.sent).toBeGreaterThanOrEqual(402);
    expect(JSON.stringify(log.body.items)).not.toContain('88300002');
    const dash = await http.get(api('/admin/dashboard')).set(auth).expect(200);
    expect(dash.body.todo.smsNearLimit).toBe(true);
  });

  it('서버 오류는 같은 것끼리 묶여 횟수만 오르고, 해결하면 목록에서 빠졌다가 다시 나면 돌아온다', async () => {
    await prisma.errorIssue.deleteMany({ where: { path: { startsWith: '/api/v1/ops-safe' } } });
    const rec = new ErrorRecorder(prisma);
    const id = '6f1c2a40-1111-4222-8333-944455556666';
    await rec.record('GET', `/api/v1/ops-safe/${id}?phone=01012345678`, new TypeError('x is undefined'));
    await rec.record('GET', `/api/v1/ops-safe/${id.replace('6f', '7f')}`, new TypeError('x is undefined'));
    const rows = await prisma.errorIssue.findMany({ where: { path: { startsWith: '/api/v1/ops-safe' } } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ path: '/api/v1/ops-safe/:id', count: 2, name: 'TypeError' });

    const t = await http.post(api('/admin/auth/login')).send({ loginId: 'ops-safe-c', password: PW }).expect(200);
    const auth = { Authorization: `Bearer ${t.body.accessToken}` };
    await http
      .post(api(`/admin/errors/${rows[0].id}/resolve`))
      .set(auth)
      .expect(200);
    let list = await http.get(api('/admin/errors')).set(auth).expect(200);
    expect(list.body.items.find((e: { id: string }) => e.id === rows[0].id)).toBeUndefined();
    await rec.record('GET', `/api/v1/ops-safe/${id}`, new TypeError('x is undefined'));
    list = await http.get(api('/admin/errors')).set(auth).expect(200);
    expect(list.body.items.find((e: { id: string }) => e.id === rows[0].id)).toMatchObject({ count: 3 });
  });
});
