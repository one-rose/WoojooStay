import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createAdminUser } from '../src/admin/admin-auth.service.js';
import { AppModule } from '../src/app.module.js';
import { isValidBizNo } from '../src/common/utils/biz-no.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

/**
 * 운영자 백오피스 — 대시보드 · 회원 · 구독·결제 · 공지 · 활동 기록.
 * 휴대폰 번호는 010-8810-xxxx 만, 사업자번호 앞자리는 81x 만 쓴다.
 */
function validBizNo(prefix: string): string {
  for (let d = 0; d <= 9; d++) if (isValidBizNo(prefix + d)) return prefix + d;
  throw new Error('no');
}

describe('운영자 백오피스 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  const api = (p: string) => `/api/v1${p}`;
  type Auth = { Authorization: string };
  let superAuth: Auth;
  let superId: string;
  let opAuth: Auth;
  let ownerAuth: Auth;
  let ownerId: string;
  let pidA: string;
  let pidB: string;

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
        agreements: { terms: true, privacy: true, marketing: true },
      })
      .expect(201);
    return { auth: { Authorization: `Bearer ${res.body.accessToken}` }, userId: res.body.user.id as string };
  }

  async function property(owner: Auth, prefix: string, name: string) {
    const p = await http
      .post(api('/properties'))
      .set(owner)
      .send({
        name,
        type: 'HOTEL',
        address: '세종 한누리대로',
        rooms: 12,
        bizNo: validBizNo(prefix),
        ownerName: '사장',
      })
      .expect(201);
    return p.body.id as string;
  }

  async function adminLogin(loginId: string, role: 'SUPER' | 'OPERATOR') {
    const a = await createAdminUser(prisma, {
      loginId,
      name: role === 'SUPER' ? '백오피스 관리자' : '백오피스 운영자',
      password: 'Office1234!x',
      role,
    });
    const r = await http.post(api('/admin/auth/login')).send({ loginId, password: 'Office1234!x' }).expect(200);
    return { auth: { Authorization: `Bearer ${r.body.accessToken}` }, id: a.id };
  }

  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(m.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
    const s = await adminLogin('office-super@woojoo.kr', 'SUPER');
    superAuth = s.auth;
    superId = s.id;
    opAuth = (await adminLogin('office-op@woojoo.kr', 'OPERATOR')).auth;
    const o = await signup('010-8810-0001', '백오피스 사장');
    ownerAuth = o.auth;
    ownerId = o.userId;
    pidA = await property(ownerAuth, '811100110', '백오피스 호텔');
    pidB = await property(ownerAuth, '812200220', '백오피스 스테이');
  });

  afterAll(async () => {
    await app.close();
  });

  it('대시보드 — 숫자 · 12주 추이 · 활성화 단계 · 할 일', async () => {
    const r = await http.get(api('/admin/dashboard')).set(opAuth).expect(200);
    expect(r.body.kpi.properties).toBeGreaterThanOrEqual(2);
    expect(r.body.kpi.newUsers).toBeGreaterThanOrEqual(1);
    expect(r.body.trend).toHaveLength(12);
    const last = r.body.trend[11];
    expect(last.properties).toBeGreaterThanOrEqual(2);
    expect(r.body.funnel.map((f: { key: string }) => f.key)).toEqual([
      'SIGNUP',
      'PROPERTY',
      'CHANNEL',
      'FIRST_SYNC',
      'FIRST_REPLY',
    ]);
    expect(r.body.funnel[1].count).toBeGreaterThanOrEqual(2);
    expect(r.body.todo).toEqual(
      expect.objectContaining({
        attention: expect.any(Number),
        syncIssues: expect.any(Number),
        trialsEnding: expect.any(Number),
      }),
    );
    // 사장님 토큰으로는 못 본다
    await http.get(api('/admin/dashboard')).set(ownerAuth).expect(401);
  });

  it('회원 — 이름 · 휴대폰 검색, 업장과 역할, 가입 방법', async () => {
    const byPhone = await http.get(api('/admin/users?q=8810-0001')).set(opAuth).expect(200);
    expect(byPhone.body.total).toBe(1);
    const u = byPhone.body.items[0];
    expect(u.id).toBe(ownerId);
    expect(u.logins).toEqual(['PHONE']);
    expect(u.marketing).toBe(true);
    expect(u.memberships.map((m: { propertyName: string }) => m.propertyName).sort()).toEqual([
      '백오피스 스테이',
      '백오피스 호텔',
    ]);
    expect(u.memberships[0].role).toBe('OWNER');
    // 응답에 비밀번호 해시가 없다
    expect(JSON.stringify(byPhone.body)).not.toContain('passwordHash');
    const byName = await http
      .get(api(`/admin/users?q=${encodeURIComponent('백오피스 사장')}&filter=owner`))
      .set(opAuth)
      .expect(200);
    expect(byName.body.items.some((x: { id: string }) => x.id === ownerId)).toBe(true);
    const staff = await http
      .get(api(`/admin/users?q=${encodeURIComponent('백오피스 사장')}&filter=staff`))
      .set(opAuth)
      .expect(200);
    expect(staff.body.total).toBe(0);
    await http.get(api('/admin/users?filter=nope')).set(opAuth).expect(400);
  });

  it('구독 · 결제 — 요금제별 수와 체험 끝나는 곳', async () => {
    const r = await http.get(api('/admin/billing')).set(opAuth).expect(200);
    expect(Array.isArray(r.body.plans)).toBe(true);
    expect(r.body.plans[0]).toEqual(
      expect.objectContaining({ code: expect.any(String), active: expect.any(Number), mrr: expect.any(Number) }),
    );
    expect(r.body.month).toEqual(expect.objectContaining({ paid: expect.any(Number), failed: expect.any(Number) }));
  });

  it('공지 — 고른 업장에만 알림, 기록 남김, 바로가기는 /app 만', async () => {
    await http
      .post(api('/admin/announcements'))
      .set(opAuth)
      .send({ text: '점검 안내', target: 'SELECTED', propertyIds: [], link: '/app' })
      .expect(400);
    await http
      .post(api('/admin/announcements'))
      .set(opAuth)
      .send({ text: '점검 안내', target: 'SELECTED', propertyIds: [pidA], link: 'https://evil.example' })
      .expect(400);
    const sent = await http
      .post(api('/admin/announcements'))
      .set(opAuth)
      .send({ text: '1월 2일 새벽 2시에 점검해요.', target: 'SELECTED', propertyIds: [pidA], link: '/app' })
      .expect(201);
    expect(sent.body.propertyCount).toBe(1);
    const got = await prisma.notification.findMany({ where: { kind: 'NOTICE', userId: ownerId } });
    expect(got).toHaveLength(1);
    expect(got[0].propertyId).toBe(pidA);
    expect(got[0].text).toContain('점검');
    // 사장님 알림 목록에 보인다
    const mine = await http
      .get(api(`/notifications?propertyId=${pidA}`))
      .set(ownerAuth)
      .expect(200);
    const list = (Array.isArray(mine.body) ? mine.body : mine.body.items) as { kind: string }[];
    expect(list.some((n) => n.kind === 'NOTICE')).toBe(true);
    // 다른 업장에는 없음
    expect(await prisma.notification.count({ where: { kind: 'NOTICE', propertyId: pidB } })).toBe(0);
    const history = await http.get(api('/admin/announcements')).set(opAuth).expect(200);
    expect(history.body[0]).toEqual(
      expect.objectContaining({ text: '1월 2일 새벽 2시에 점검해요.', propertyCount: 1, admin: '백오피스 운영자' }),
    );
  });

  it('활동 기록 — 바꾼 요청만 한 줄씩, 실패한 요청은 안 남음', async () => {
    const before = await prisma.adminAuditLog.count();
    await http
      .patch(api(`/admin/properties/${pidB}/manager`))
      .set(superAuth)
      .send({ managerId: superId })
      .expect(200);
    await http
      .patch(api(`/admin/properties/${pidB}/pilot`))
      .set(superAuth)
      .send({ group: '세종 1차' })
      .expect(200);
    // 읽기는 기록 안 함
    await http
      .get(api(`/admin/properties/${pidB}`))
      .set(superAuth)
      .expect(200);
    // 실패한 요청도 기록 안 함
    await http.post(api('/admin/announcements')).set(superAuth).send({ text: 'x', target: 'ALL' }).expect(400);
    expect(await prisma.adminAuditLog.count()).toBe(before + 2);

    const r = await http
      .get(api(`/admin/audit?adminId=${superId}`))
      .set(opAuth)
      .expect(200);
    const summaries = r.body.items.map((i: { summary: string }) => i.summary);
    expect(summaries[0]).toBe('백오피스 스테이 실증 업장 지정 (세종 1차)');
    expect(summaries[1]).toBe('백오피스 스테이 담당 운영자를 백오피스 관리자(으)로 바꿈');
    expect(r.body.items[0].admin.name).toBe('백오피스 관리자');
    expect(r.body.items[0].targetId).toBe(pidB);
    // 공지 보낸 것도 남아 있다
    const all = await http.get(api('/admin/audit')).set(opAuth).expect(200);
    expect(all.body.items.some((i: { action: string }) => i.action === 'notice.send')).toBe(true);
  });

  it('예시 평면도 — 시연 서버(시험 환경)에서 8~10층 20실, 906호는 확인 필요, 있는 호수는 taken', async () => {
    await prisma.room.create({ data: { propertyId: pidA, number: '801', floor: 8 } });
    const r = await http
      .get(api(`/properties/${pidA}/rooms/floor-plan/sample`))
      .set(ownerAuth)
      .expect(200);
    expect(r.body.engine).toBe('sample');
    expect(r.body.photos).toEqual(['8f', '9f', '10f']);
    expect(r.body.rooms).toHaveLength(20);
    expect(r.body.rooms.find((x: { number: string }) => x.number === '906').unsure).toBeTruthy();
    expect(r.body.rooms.find((x: { number: string }) => x.number === '801').taken).toBe(true);
    expect(r.body.rooms.find((x: { number: string }) => x.number === '802').taken).toBe(false);
    // 남의 업장은 못 본다
    const other = await signup('010-8810-0002', '남의 사장');
    await http
      .get(api(`/properties/${pidA}/rooms/floor-plan/sample`))
      .set(other.auth)
      .expect(404);
  });

  it('업장 사용 — 최근 30일 기능별 횟수', async () => {
    await prisma.usageEvent.createMany({
      data: [
        { propertyId: pidA, userId: ownerId, kind: 'REPLY_POST' },
        { propertyId: pidA, userId: ownerId, kind: 'REPLY_POST' },
        { propertyId: pidA, userId: ownerId, kind: 'LEDGER_VIEW' },
      ],
    });
    const r = await http
      .get(api(`/admin/properties/${pidA}/usage`))
      .set(opAuth)
      .expect(200);
    expect(r.body.days).toBeGreaterThanOrEqual(1);
    expect(r.body.kinds[0]).toEqual({ kind: 'REPLY_POST', count: 2 });
  });
});
