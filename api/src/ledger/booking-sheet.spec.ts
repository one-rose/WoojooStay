import { describe, expect, it } from 'vitest';
import { decodeText, maskName, parseCsv, readBookingSheet, toAmount, toDate } from './booking-sheet.js';

describe('예약 엑셀 읽기', () => {
  it('날짜 · 금액 · 이름', () => {
    expect(toDate('2026.11.03')).toBe('2026-11-03');
    expect(toDate('2026-11-3 15:00')).toBe('2026-11-03');
    expect(toDate('2026년 11월 3일')).toBe('2026-11-03');
    expect(toDate('20261103')).toBe('2026-11-03');
    expect(toDate('46329')).toBe('2026-11-03');
    expect(toDate('2026-02-30')).toBeNull();
    expect(toAmount('120,000원')).toBe(120000);
    expect(toAmount('₩ 99,000')).toBe(99000);
    expect(toAmount('무료')).toBeNull();
    expect(maskName('홍길동')).toBe('홍*동');
    expect(maskName('김철')).toBe('김*');
    expect(maskName('김*수')).toBe('김*수');
    expect(maskName('John Smith')).toBe('J*** S****');
  });

  it('안내 문구가 위에 있어도 머리글을 찾고, 할인금액을 판매가로 착각하지 않는다', () => {
    const rows = parseCsv(
      [
        '야놀자 예약 내역 (2026-11)',
        '',
        '예약번호,예약자명,객실명,이용구분,입실일,퇴실일,할인금액,판매금액,수수료,예약상태',
        'Y-1,홍길동,디럭스,숙박,2026-11-03,2026-11-04,"5,000","120,000",12000,예약완료',
        'Y-2,김철수,스탠다드,대실,2026-11-05,2026-11-05,0,40000,4000,취소',
        'Y-3,이영희,디럭스,숙박,2026-11-06,,0,무료,0,예약완료',
        ',,,,,,,"160,000",,합계',
        'Y-1,홍길동,디럭스,숙박,2026-11-03,2026-11-04,0,120000,0,예약완료',
      ].join('\n'),
    );
    const r = readBookingSheet(rows);
    expect(r.missing).toEqual([]);
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({
      reservationNo: 'Y-1',
      guestName: '홍*동',
      roomType: '디럭스',
      stayType: 'OVERNIGHT',
      checkinDate: '2026-11-03',
      checkoutDate: '2026-11-04',
      saleAmount: 120000,
      discount: 5000,
      commission: 12000,
      status: 'CONFIRMED',
    });
    expect(r.items[1]).toMatchObject({ stayType: 'DAYUSE', status: 'CANCELLED', checkoutDate: '2026-11-05' });
    expect(r.skipped.map((s) => s.row)).toEqual([6, 7, 8]);
  });

  it('꼭 필요한 칸이 없으면 무엇이 없는지 알려 준다', () => {
    const r = readBookingSheet([
      ['이름', '객실', '메모'],
      ['a', 'b', 'c'],
    ]);
    expect(r.items).toEqual([]);
    expect(r.missing).toEqual(['예약번호', '입실일', '금액']);
  });

  it('엑셀이 저장한 EUC-KR CSV 도 읽는다', () => {
    const buf = Buffer.from(new Uint8Array([0xbf, 0xb9, 0xbe, 0xe0, 0xb9, 0xf8, 0xc8, 0xa3])); // '예약번호'
    expect(decodeText(buf)).toBe('예약번호');
  });
});
