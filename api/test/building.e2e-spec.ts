import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { isValidBizNo } from '../src/common/utils/biz-no.js';
import { BuildingSource, type BuildingLookup } from '../src/properties/building.source.js';
import { setupApp } from '../src/setup-app.js';

function validBizNo(prefix = '918273645'): string {
  for (let d = 0; d <= 9; d++) if (isValidBizNo(prefix + d)) return prefix + d;
  throw new Error('no');
}

/** 주소에 '없는'이 들어가면 대장에 건물 없음, 그 밖에는 10층 호텔 */
class FakeBuildings extends BuildingSource {
  calls: string[] = [];
  lookup(address: string): Promise<BuildingLookup> {
    this.calls.push(address);
    if (address.includes('없는'))
      return Promise.resolve({ status: 'none', roadAddress: null, title: null, floors: [] });
    return Promise.resolve({
      status: 'ok',
      roadAddress: `${address} (도로명)`,
      title: {
        name: null,
        mainPurpose: '숙박시설',
        etcPurpose: '일반숙박시설',
        floorsAbove: 10,
        floorsBelow: 1,
        totalAreaM2: 3812,
        approvedAt: '2009-06-18',
        structure: '철근콘크리트구조',
        elevators: 2,
        parking: 24,
      },
      floors: [
        { no: -1, label: '지하1층', purpose: '주차장', areaM2: 400, lodging: false },
        { no: 2, label: '2층', purpose: '숙박시설', areaM2: 300, lodging: true },
        { no: 3, label: '3층', purpose: '숙박시설', areaM2: 300, lodging: true },
      ],
    });
  }
}

describe('업장 건물 현황 (e2e)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  const fake = new FakeBuildings();
  let owner = '';
  let staff = '';
  let pid = '';
  const api = (path: string) => `/api/v1${path}`;

  async function signup(phone: string, name: string) {
    const sent = await http.post(api('/auth/phone/send-code')).send({ phone, purpose: 'signup' }).expect(200);
    const v = await http
      .post(api('/auth/phone/verify'))
      .send({ phone, purpose: 'signup', code: sent.body.devCode })
      .expect(200);
    const s = await http
      .post(api('/auth/signup'))
      .send({
        verificationToken: v.body.verificationToken,
        name,
        password: 'woojoo1234',
        agreements: { terms: true, privacy: true, marketing: false },
      })
      .expect(201);
    return s.body.accessToken as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(BuildingSource)
      .useValue(fake)
      .compile();
    app = setupApp(moduleRef.createNestApplication());
    await app.init();
    http = request(app.getHttpServer());
    owner = await signup('010-7200-0001', '사장');
    const p = await http
      .post(api('/properties'))
      .set({ Authorization: `Bearer ${owner}` })
      .send({
        name: '레인보우',
        type: 'HOTEL',
        address: '대전 서구 둔산동 1',
        rooms: 5,
        bizNo: validBizNo(),
        ownerName: '사장',
      })
      .expect(201);
    pid = p.body.id;
    // 직원 초대 → 수락
    const inv = await http
      .post(api(`/properties/${pid}/invitations`))
      .set({ Authorization: `Bearer ${owner}` })
      .send({ phone: '010-7200-0002', role: 'STAFF' })
      .expect(201);
    staff = await signup('010-7200-0002', '직원');
    await http
      .post(api('/invitations/accept'))
      .set({ Authorization: `Bearer ${staff}` })
      .send({ token: inv.body.devToken })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('처음 열면 주소로 받아 오고, 다음부터는 받아 둔 것 — 층별 객실은 등록한 객실 기준', async () => {
    const o = { Authorization: `Bearer ${owner}` };
    await http
      .post(api(`/properties/${pid}/rooms`))
      .set(o)
      .send({
        rooms: [
          { number: '201', floor: 2 },
          { number: '202', floor: 2 },
          { number: '301', floor: 3 },
          { number: '별관' },
        ],
      })
      .expect(201);
    const a = await http
      .get(api(`/properties/${pid}/building`))
      .set(o)
      .expect(200);
    expect(a.body).toMatchObject({
      status: 'ok',
      address: '대전 서구 둔산동 1',
      title: { floorsAbove: 10, elevators: 2 },
      rooms: { registered: 5, listed: 4 },
    });
    expect(a.body.rooms.byFloor).toEqual([
      { floor: 2, count: 2 },
      { floor: 3, count: 1 },
      { floor: null, count: 1 },
    ]);
    expect(a.body.fetchedAt).toBeTruthy();
    await http
      .get(api(`/properties/${pid}/building`))
      .set(o)
      .expect(200);
    expect(fake.calls).toHaveLength(1);
    // 업장 정보 응답에는 싣지 않는다
    const p = await http
      .get(api(`/properties/${pid}`))
      .set(o)
      .expect(200);
    expect(p.body.buildingInfo).toBeUndefined();
  });

  it('업장 주소를 바꾸면 다시 받아 오고, 대장에 건물이 없으면 none', async () => {
    const o = { Authorization: `Bearer ${owner}` };
    await http
      .patch(api(`/properties/${pid}`))
      .set(o)
      .send({ address: '어딘가 없는 주소' })
      .expect(200);
    const b = await http
      .get(api(`/properties/${pid}/building`))
      .set(o)
      .expect(200);
    expect(b.body).toMatchObject({ status: 'none', title: null, floors: [] });
    expect(fake.calls).toHaveLength(2);
    await http
      .patch(api(`/properties/${pid}`))
      .set(o)
      .send({ address: '대전 서구 둔산동 1' })
      .expect(200);
  });

  it('직원은 보기만, 다시 불러오기는 사장님 · 매니저만', async () => {
    const s = { Authorization: `Bearer ${staff}` };
    const v = await http
      .get(api(`/properties/${pid}/building`))
      .set(s)
      .expect(200);
    expect(v.body.status).toBe('ok');
    await http
      .post(api(`/properties/${pid}/building/refresh`))
      .set(s)
      .expect(403);
    const before = fake.calls.length;
    await http
      .post(api(`/properties/${pid}/building/refresh`))
      .set({ Authorization: `Bearer ${owner}` })
      .expect(200);
    expect(fake.calls).toHaveLength(before + 1);
  });
});
