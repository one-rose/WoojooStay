import { toFloors, toTitle } from './building.source.js';

describe('건축물대장 요약', () => {
  it('표제부 — 층수 · 엘리베이터(승용+비상) · 주차(4칸 합) · 사용승인일', () => {
    const t = toTitle({
      bldNm: '레인보우',
      mainPurpsCdNm: '숙박시설',
      grndFlrCnt: 10,
      ugrndFlrCnt: '1',
      totArea: '3812.5',
      useAprDay: '20090618',
      strctCdNm: '철근콘크리트구조',
      rideUseElvtCnt: 1,
      emgenUseElvtCnt: 1,
      indrMechUtcnt: 0,
      oudrAutoUtcnt: 12,
      indrAutoUtcnt: '12',
    });
    expect(t).toMatchObject({
      floorsAbove: 10,
      floorsBelow: 1,
      totalAreaM2: 3812.5,
      approvedAt: '2009-06-18',
      elevators: 2,
      parking: 24,
    });
    expect(toTitle({}).elevators).toBeNull();
  });

  it('층별개요 — 주건축물 · 가장 큰 동만, 지하 → 지상, 같은 층은 한 줄', () => {
    const f = toFloors([
      {
        mainAtchGbCd: '0',
        dongNm: '본관',
        flrGbCd: '20',
        flrNo: 2,
        flrNoNm: '2층',
        mainPurpsCdNm: '숙박시설',
        area: 300,
      },
      {
        mainAtchGbCd: '0',
        dongNm: '본관',
        flrGbCd: '10',
        flrNo: 1,
        flrNoNm: '지하1층',
        mainPurpsCdNm: '주차장',
        area: 400,
      },
      {
        mainAtchGbCd: '0',
        dongNm: '본관',
        flrGbCd: '20',
        flrNo: 1,
        flrNoNm: '1층',
        mainPurpsCdNm: '제2종근린생활시설',
        area: 200,
      },
      {
        mainAtchGbCd: '0',
        dongNm: '본관',
        flrGbCd: '20',
        flrNo: 1,
        flrNoNm: '1층',
        mainPurpsCdNm: '숙박시설',
        area: 100,
      },
      { mainAtchGbCd: '0', dongNm: '별관', flrGbCd: '20', flrNo: 1, mainPurpsCdNm: '창고', area: 50 },
      { mainAtchGbCd: '1', dongNm: '본관', flrGbCd: '20', flrNo: 1, mainPurpsCdNm: '부속', area: 999 },
    ]);
    expect(f.map((x) => x.no)).toEqual([-1, 1, 2]);
    expect(f[0]).toMatchObject({ label: '지하1층', lodging: false });
    expect(f[1]).toMatchObject({ areaM2: 300, lodging: true });
    expect(f[1]!.purpose).toBe('제2종근린생활시설 / 숙박시설');
    expect(f[2]!.lodging).toBe(true);
  });
});
