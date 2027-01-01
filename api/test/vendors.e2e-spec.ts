import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { isValidBizNo } from '../src/common/utils/biz-no.js';
import { kstDate, kstMonth } from '../src/common/utils/dates.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';
import { VendorsService } from '../src/vendors/vendors.service.js';

function validBizNo(prefix = '223456789'): string {
  for (let d = 0; d <= 9; d++) if (isValidBizNo(prefix + d)) return prefix + d;
  throw new Error('no');
}

describe('지출관리 — 거래처 · 입고 · 지급 · 고정비 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  let token = '';
  let pid = '';
  const api = (path: string) => `/api/v1${path}`;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const today = kstDate();
  const month = kstMonth();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(moduleRef.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
    const phone = '010-7100-0001';
    const sent = await http.post(api('/auth/phone/send-code')).send({ phone, purpose: 'signup' }).expect(200);
    const v = await http
      .post(api('/auth/phone/verify'))
      .send({ phone, purpose: 'signup', code: sent.body.devCode })
      .expect(200);
    const s = await http
      .post(api('/auth/signup'))
      .send({
        verificationToken: v.body.verificationToken,
        name: '사장',
        password: 'woojoo1234',
        agreements: { terms: true, privacy: true, marketing: false },
      })
      .expect(201);
    token = s.body.accessToken;
    const p = await http
      .post(api('/properties'))
      .set(auth())
      .send({ name: '거래처 호텔', type: 'HOTEL', address: '대전', rooms: 20, bizNo: validBizNo(), ownerName: '사장' })
      .expect(201);
    pid = p.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  let linen = '';
  let card = '';

  it('거래처 등록 — 계좌는 끝 4자리만 보이고, 같은 이름은 거절', async () => {
    const r = await http
      .post(api(`/properties/${pid}/vendors`))
      .set(auth())
      .send({
        name: '크린린넨',
        category: 'LAUNDRY',
        bankName: '국민',
        accountNo: '123-456-782281',
        accountHolder: '크린린넨',
        terms: 'MONTH_END',
      })
      .expect(201);
    expect(r.body.accountMasked).toBe('***2281');
    linen = r.body.id;
    await http
      .post(api(`/properties/${pid}/vendors`))
      .set(auth())
      .send({ name: '크린린넨', category: 'LAUNDRY', terms: 'MONTH_END' })
      .expect(409);
    const c = await http
      .post(api(`/properties/${pid}/vendors`))
      .set(auth())
      .send({ name: '쿠팡', category: 'AMENITY', terms: 'CARD' })
      .expect(201);
    card = c.body.id;
  });

  it('명세서 → 지출 + 미지급금, 카드 거래처는 바로 지급, 확인 필요는 나중에', async () => {
    await http
      .post(api(`/properties/${pid}/vendors/${linen}/invoices`))
      .set(auth())
      .send({ date: today, amount: 1_310_000, memo: '린넨 세탁' })
      .expect(201);
    const pending = await http
      .post(api(`/properties/${pid}/vendors/${linen}/invoices`))
      .set(auth())
      .send({ date: today, amount: 200_000, checked: false })
      .expect(201);
    await http
      .post(api(`/properties/${pid}/vendors/${card}/invoices`))
      .set(auth())
      .send({ date: today, amount: 50_000 })
      .expect(201);
    let list = await http
      .get(api(`/properties/${pid}/vendors`))
      .set(auth())
      .expect(200);
    const l = list.body.vendors.find((v: { id: string }) => v.id === linen);
    expect(l).toMatchObject({ invoiced: 1_310_000, unpaid: 1_310_000, uncheckedCount: 1 });
    expect(list.body.vendors.find((v: { id: string }) => v.id === card)).toMatchObject({ unpaid: 0, paid: 50_000 });
    const exp = await http
      .get(api(`/properties/${pid}/expenses`))
      .set(auth())
      .expect(200);
    expect(exp.body.total).toBe(1_360_000);

    await http
      .post(api(`/properties/${pid}/vendor-invoices/${pending.body.id}/check`))
      .set(auth())
      .expect(200);
    list = await http
      .get(api(`/properties/${pid}/vendors`))
      .set(auth())
      .expect(200);
    expect(list.body.totals).toMatchObject({ invoiced: 1_560_000, unpaid: 1_510_000, unpaidVendors: 1 });
  });

  it('대량이체 파일 — 계좌 · 미지급금, 그리고 한 번에 지급 처리', async () => {
    const f = await http
      .get(api(`/properties/${pid}/vendor-payments/transfer-file`))
      .query({ vendorIds: `${linen},${card}` })
      .set(auth())
      .expect(200);
    expect(f.text).toContain('국민,123-456-782281,크린린넨,1510000');
    expect(f.text).not.toContain('쿠팡');
    await http
      .post(api(`/properties/${pid}/vendor-payments/batch`))
      .set(auth())
      .send({ date: today, items: [{ vendorId: linen, amount: 1_510_000 }] })
      .expect(201);
    const list = await http
      .get(api(`/properties/${pid}/vendors`))
      .set(auth())
      .expect(200);
    expect(list.body.totals.unpaid).toBe(0);
  });

  it('발주 → 덜 온 입고 → 받은 만큼만 지출 · 매입', async () => {
    const o = await http
      .post(api(`/properties/${pid}/orders`))
      .set(auth())
      .send({ item: '일회용 슬리퍼', qty: 300, unit: '켤레', vendor: '크린린넨', vendorId: linen, amount: 270_000 })
      .expect(201);
    expect(o.body.vendor).toBe('크린린넨');
    await http
      .patch(api(`/properties/${pid}/orders/${o.body.id}`))
      .set(auth())
      .send({ status: 'RECEIVED', receivedQty: 400 })
      .expect(400);
    const r = await http
      .patch(api(`/properties/${pid}/orders/${o.body.id}`))
      .set(auth())
      .send({ status: 'RECEIVED', receivedQty: 280 })
      .expect(200);
    expect(r.body).toMatchObject({ receivedQty: 280, receivedAmount: 252_000 });
    const d = await http
      .get(api(`/properties/${pid}/vendors/${linen}`))
      .set(auth())
      .expect(200);
    const inv = d.body.invoices.find((i: { fromOrder: boolean }) => i.fromOrder);
    expect(inv).toMatchObject({ amount: 252_000, memo: '일회용 슬리퍼 280켤레 (미입고 20켤레)' });
  });

  it('고정비 — 지급일에 한 번만 지출로', async () => {
    const day = Number(today.slice(8, 10));
    const f = await http
      .post(api(`/properties/${pid}/fixed-costs`))
      .set(auth())
      .send({ name: '월세', category: 'ETC', amount: 2_200_000, payDay: day })
      .expect(201);
    expect(f.body.nextDate).toBe(today);
    const svc = app.get(VendorsService);
    expect((await svc.postFixedDue(today)).posted).toBeGreaterThanOrEqual(1);
    await svc.postFixedDue(today);
    const n = await prisma.expense.count({ where: { propertyId: pid, source: 'FIXED' } });
    expect(n).toBe(1);
    const list = await http
      .get(api(`/properties/${pid}/fixed-costs`))
      .set(auth())
      .expect(200);
    expect(list.body.monthly).toBe(2_200_000);
    expect(list.body.items[0].nextDate > today).toBe(true);
    expect(month).toBe(today.slice(0, 7));
  });
});
