import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { isValidBizNo } from '../src/common/utils/biz-no.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

/**
 * 채널 자동 연동 전 — 리뷰 직접 올리기 · 예약 엑셀 올리기.
 * 휴대폰 번호는 010-8700-xxxx 만, 사업자번호 앞자리는 87x 만 쓴다.
 */
function validBizNo(prefix: string): string {
  for (let d = 0; d <= 9; d++) if (isValidBizNo(prefix + d)) return prefix + d;
  throw new Error('no');
}

describe('직접 올리기 — 리뷰 · 예약 엑셀 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  const api = (p: string) => `/api/v1${p}`;
  type Auth = { Authorization: string };
  let owner: Auth;
  let pid: string;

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

  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(m.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
    owner = await signup('010-8700-0001', '직접 사장');
    const p = await http
      .post(api('/properties'))
      .set(owner)
      .send({
        name: '직접 호텔',
        type: 'HOTEL',
        address: '대전 서구',
        rooms: 10,
        bizNo: validBizNo('871100110'),
        ownerName: '사장',
      })
      .expect(201);
    pid = p.body.id as string;
  });

  afterAll(async () => {
    await app.close();
  });

  it('리뷰를 직접 올리면 AI(또는 말투) 초안이 생기고, 답글은 복사해서 붙여넣기 — 같은 리뷰는 한 번만', async () => {
    const body = {
      channel: 'HOTELS',
      rating: 2,
      body: '방이 좀 추웠어요. 직원분은 친절했어요.',
      author: '박*호',
      postedAt: '2026-12-20',
    };
    const r = await http
      .post(api(`/properties/${pid}/reviews/manual`))
      .set(owner)
      .send(body)
      .expect(201);
    expect(r.body).toMatchObject({
      channel: 'HOTELS',
      rating: 2,
      manual: true,
      replyMode: 'COPY',
      status: 'UNANSWERED',
    });
    expect(r.body.draft?.text?.length).toBeGreaterThan(5);
    // 직접 올린 건 알림을 보내지 않는다
    expect(await prisma.notification.count({ where: { propertyId: pid, kind: 'REVIEW' } })).toBe(0);
    // 같은 내용 다시 → 거절
    const dup = await http
      .post(api(`/properties/${pid}/reviews/manual`))
      .set(owner)
      .send(body)
      .expect(409);
    expect(dup.body.errorCode).toBe('REVIEW_DUPLICATE');
    // 호텔스닷컴(자동 게시 채널)이어도 직접 올린 리뷰는 채널 연결 없이 복사 게시로 기록
    const post = await http
      .post(api(`/properties/${pid}/reviews/${r.body.id}/reply`))
      .set(owner)
      .send({ text: '불편을 드려 죄송합니다.' })
      .expect(201);
    expect(post.body.reply.via).toBe('COPY');
    expect(post.body.copyTo).toContain('expedia');
  });

  it('예약 CSV — 미리 보기는 저장하지 않고, 올리면 매출장부에, 다시 올려도 두 번 잡히지 않는다', async () => {
    const csv = [
      '예약번호,예약자명,객실명,입실일,퇴실일,판매금액,수수료,상태',
      'A-1,홍길동,디럭스,2026-11-03,2026-11-04,"120,000",12000,예약완료',
      'A-2,김철수,스탠다드,2026-11-05,2026-11-06,80000,8000,취소',
      'A-3,이영희,디럭스,날짜없음,,90000,0,예약완료',
    ].join('\n');
    const send = (dry: boolean) =>
      http
        .post(api(`/properties/${pid}/ledger/bookings/import`))
        .set(owner)
        .field('channel', 'YANOLJA')
        .field('dryRun', dry ? '1' : '0')
        .attach('file', Buffer.from(csv, 'utf8'), '야놀자 예약.csv');
    const dry = await send(true).expect(200);
    expect(dry.body).toMatchObject({
      created: 2,
      updated: 0,
      cancelled: 1,
      sales: 120000,
      skippedCount: 1,
      dryRun: true,
    });
    expect(await prisma.booking.count({ where: { propertyId: pid } })).toBe(0);

    await send(false).expect(200);
    const again = await send(false).expect(200);
    expect(again.body).toMatchObject({ created: 0, updated: 2 });
    const rows = await prisma.booking.findMany({ where: { propertyId: pid }, orderBy: { reservationNo: 'asc' } });
    expect(rows.map((b) => [b.reservationNo, b.guestName, b.saleAmount, b.status])).toEqual([
      ['A-1', '홍*동', 120000, 'CONFIRMED'],
      ['A-2', '김*수', 80000, 'CANCELLED'],
    ]);
    const ledger = await http
      .get(api(`/properties/${pid}/ledger`))
      .set(owner)
      .query({ month: '2026-11' })
      .expect(200);
    expect(JSON.stringify(ledger.body)).toContain('120000');
  });

  it('칸이 없거나 엑셀이 아니면 까닭을 알려 준다', async () => {
    const bad = await http
      .post(api(`/properties/${pid}/ledger/bookings/import`))
      .set(owner)
      .field('channel', 'YANOLJA')
      .attach('file', Buffer.from('이름,메모\na,b', 'utf8'), 'x.csv')
      .expect(400);
    expect(bad.body.errorCode).toBe('SHEET_COLUMNS');
    const type = await http
      .post(api(`/properties/${pid}/ledger/bookings/import`))
      .set(owner)
      .field('channel', 'YANOLJA')
      .attach('file', Buffer.from('xx'), 'x.xls')
      .expect(400);
    expect(type.body.errorCode).toBe('SHEET_TYPE');
  });
});
