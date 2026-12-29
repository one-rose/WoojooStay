import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { isValidBizNo } from '../src/common/utils/biz-no.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';
import { kindHours, shiftTypeOf } from '../src/staff/schedule.service.js';

/**
 * 근무표 — 업장이 정하는 근무 종류(24시간 · 주간 · 교육 …) + 한 달 표.
 * 휴대폰 번호는 010-8800-xxxx 만, 사업자번호 앞자리는 88x 만 쓴다.
 */
function validBizNo(prefix: string): string {
  for (let d = 0; d <= 9; d++) if (isValidBizNo(prefix + d)) return prefix + d;
  throw new Error('no');
}

describe('근무표 — 근무 종류 · 월간 표 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  const api = (p: string) => `/api/v1${p}`;
  type Auth = { Authorization: string };
  let owner: Auth;
  let pid: string;
  let a: string;
  let b: string;

  async function signup(phone: string, name: string): Promise<Auth> {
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
    return { Authorization: `Bearer ${res.body.accessToken}` };
  }

  const employee = async (name: string, phone: string, hiredDate: string) =>
    (
      await http
        .post(api(`/properties/${pid}/staff/employees`))
        .set(owner)
        .send({ name, phone, jobRole: 'FRONT', payType: 'HOURLY', payAmount: 11000, hiredDate })
        .expect(201)
    ).body.id as string;

  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(m.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
    owner = await signup('010-8800-0001', '근무표 사장');
    pid = (
      await http
        .post(api('/properties'))
        .set(owner)
        .send({
          name: '근무표 호텔',
          type: 'HOTEL',
          address: '대전 유성구',
          rooms: 30,
          bizNo: validBizNo('881100110'),
          ownerName: '사장',
        })
        .expect(201)
    ).body.id;
    a = await employee('김선임', '010-8800-1001', '2026-01-01');
    b = await employee('주신입', '010-8800-1002', '2026-10-05');
  });

  afterAll(async () => {
    await app.close();
  });

  it('구분 · 시간 계산', () => {
    expect(shiftTypeOf({ category: 'WORK', startTime: '10:00' })).toBe('DAY');
    expect(shiftTypeOf({ category: 'WORK', startTime: '22:00' })).toBe('NIGHT');
    expect(shiftTypeOf({ category: 'TRAINING', startTime: '09:00' })).toBe('DAY');
    expect(shiftTypeOf({ category: 'OFF', startTime: null })).toBe('OFF');
    expect(kindHours({ startTime: '10:00', endTime: '10:00' })).toBe(24);
    expect(kindHours({ startTime: '10:00', endTime: '19:00' })).toBe(9);
    expect(kindHours({ startTime: '22:00', endTime: '09:00' })).toBe(11);
  });

  it('처음 열면 주간 · 야간 · 휴무, 24시간 · 교육을 만들고 고치고 지운다', async () => {
    const k0 = await http
      .get(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .expect(200);
    expect(k0.body.map((k: { name: string }) => k.name)).toEqual(['주간', '야간', '휴무']);
    const h24 = await http
      .post(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .send({ name: '24시간', short: '24시', color: 'navy', category: 'WORK', startTime: '10:00', endTime: '10:00' })
      .expect(201);
    expect(h24.body).toMatchObject({ hours: 24, archived: false });
    await http
      .post(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .send({ name: '24시간', short: '24', color: 'navy', category: 'WORK', startTime: '10:00', endTime: '10:00' })
      .expect(400);
    await http
      .post(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .send({ name: '이상한 색', short: 'x', color: '#ff0000', category: 'WORK', startTime: '10:00', endTime: '10:00' })
      .expect(400);
    await http
      .post(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .send({ name: '시간 없음', short: 'x', color: 'blue', category: 'WORK' })
      .expect(400);
    const edu = await http
      .post(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .send({
        name: '교육(주간)',
        short: '교육',
        color: 'amber',
        category: 'TRAINING',
        startTime: '10:00',
        endTime: '19:00',
      })
      .expect(201);
    const unused = await http
      .post(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .send({ name: '잠깐', short: '잠', color: 'rose', category: 'OFF' })
      .expect(201);
    const del = await http
      .delete(api(`/properties/${pid}/staff/shift-kinds/${unused.body.id}`))
      .set(owner)
      .expect(200);
    expect(del.body).toMatchObject({ archived: false });
    const list = await http
      .get(api(`/properties/${pid}/staff/shift-kinds`))
      .set(owner)
      .expect(200);
    expect(list.body.map((k: { name: string }) => k.name)).toEqual(['주간', '야간', '휴무', '24시간', '교육(주간)']);
    expect(edu.body.category).toBe('TRAINING');
  });

  it('월간 표 — 여러 칸 한 번에, 메모(동행), 비우기, 입사 전은 막고 하나라도 틀리면 저장 안 함', async () => {
    const kinds = (
      await http
        .get(api(`/properties/${pid}/staff/shift-kinds`))
        .set(owner)
        .expect(200)
    ).body as {
      id: string;
      name: string;
    }[];
    const id = (n: string) => kinds.find((k) => k.name === n)!.id;
    const put = (items: unknown[]) =>
      http
        .put(api(`/properties/${pid}/staff/schedule/cells`))
        .set(owner)
        .send({ items });
    await put([
      { employeeId: a, workDate: '2026-10-01', kindId: id('24시간') },
      { employeeId: a, workDate: '2026-10-02', kindId: id('휴무') },
      { employeeId: a, workDate: '2026-10-04', kindId: id('24시간'), note: '주신입 동행' },
      { employeeId: b, workDate: '2026-10-06', kindId: id('교육(주간)') },
    ]).expect(200);
    // 입사(10-05) 전 날짜가 하나 섞이면 전부 거절
    const bad = await put([
      { employeeId: a, workDate: '2026-10-07', kindId: id('24시간') },
      { employeeId: b, workDate: '2026-10-03', kindId: id('24시간') },
    ]).expect(400);
    expect(bad.body.message).toContain('입사 전');
    // 비우기 · 메모는 보내지 않으면 그대로
    await put([
      { employeeId: a, workDate: '2026-10-02', kindId: null },
      { employeeId: a, workDate: '2026-10-04', kindId: id('24시간') },
    ]).expect(200);
    const m = await http
      .get(api(`/properties/${pid}/staff/schedule`))
      .set(owner)
      .query({ month: '2026-10' })
      .expect(200);
    expect(m.body.dates).toHaveLength(31);
    expect(m.body.members.map((x: { name: string }) => x.name)).toEqual(['김선임', '주신입']);
    expect(m.body.members[1].from).toBe('2026-10-05');
    expect(m.body.cells[a]).toEqual({
      '2026-10-01': { kindId: id('24시간'), note: null },
      '2026-10-04': { kindId: id('24시간'), note: '주신입 동행' },
    });
    expect(m.body.cells[b]['2026-10-06'].kindId).toBe(id('교육(주간)'));
    expect(await prisma.workShift.count({ where: { employeeId: a, workDate: new Date('2026-10-07') } })).toBe(0);
    // 앱이 쓰는 큰 구분도 맞게
    const row = await prisma.workShift.findFirst({ where: { employeeId: b } });
    expect(row?.shiftType).toBe('DAY');
  });

  it('근무 종류를 고치면 짠 칸의 큰 구분도 바뀌고, 쓴 종류를 지우면 숨기기만', async () => {
    const kinds = (
      await http
        .get(api(`/properties/${pid}/staff/shift-kinds`))
        .set(owner)
        .expect(200)
    ).body as {
      id: string;
      name: string;
    }[];
    const h24 = kinds.find((k) => k.name === '24시간')!.id;
    await http
      .put(api(`/properties/${pid}/staff/shift-kinds/${h24}`))
      .set(owner)
      .send({ name: '24시간', short: '24시', color: 'navy', category: 'WORK', startTime: '22:00', endTime: '22:00' })
      .expect(200);
    const rows = await prisma.workShift.findMany({ where: { kindId: h24 } });
    expect(rows.every((r) => r.shiftType === 'NIGHT')).toBe(true);
    const del = await http
      .delete(api(`/properties/${pid}/staff/shift-kinds/${h24}`))
      .set(owner)
      .expect(200);
    expect(del.body).toMatchObject({ archived: true });
    const m = await http
      .get(api(`/properties/${pid}/staff/schedule`))
      .set(owner)
      .query({ month: '2026-10' })
      .expect(200);
    expect(m.body.kinds.find((k: { id: string }) => k.id === h24).archived).toBe(true);
    expect(m.body.cells[a]['2026-10-01'].kindId).toBe(h24);
    // 숨긴 종류는 새로 고를 수 없다
    await http
      .put(api(`/properties/${pid}/staff/schedule/cells`))
      .set(owner)
      .send({ items: [{ employeeId: a, workDate: '2026-10-10', kindId: h24 }] })
      .expect(400);
  });

  it('특이사항 · 다른 업장 사람은 못 봄', async () => {
    await http
      .put(api(`/properties/${pid}/staff/schedule/2026-10/memo`))
      .set(owner)
      .send({ body: '10/9 소방 점검 — 오전 근무자 대기' })
      .expect(200);
    const m = await http
      .get(api(`/properties/${pid}/staff/schedule`))
      .set(owner)
      .query({ month: '2026-10' })
      .expect(200);
    expect(m.body.memo).toBe('10/9 소방 점검 — 오전 근무자 대기');
    const other = await signup('010-8800-0002', '다른 사장');
    // 남의 업장은 있는지도 알려 주지 않는다
    await http
      .get(api(`/properties/${pid}/staff/schedule`))
      .set(other)
      .expect(404);
  });
});
