import { describe, expect, it } from 'vitest';
import { dayIn, dueDate, isPayDay, lastDayOf } from './vendors.service.js';

describe('거래처 지급 기한 · 고정비 지급일', () => {
  it('말일 · 없는 날은 말일로', () => {
    expect(lastDayOf('2027-02')).toBe(28);
    expect(lastDayOf('2028-02')).toBe(29);
    expect(dayIn('2027-02', 31)).toBe('2027-02-28');
    expect(dayIn('2026-12', 5)).toBe('2026-12-05');
  });
  it('정산 조건별 지급 기한', () => {
    expect(dueDate('MONTH_END', null, '2026-12')).toBe('2026-12-31');
    expect(dueDate('MONTHLY', 10, '2026-12')).toBe('2027-01-10');
    expect(dueDate('PER_ORDER', null, '2026-12')).toBeNull();
    expect(dueDate('CARD', null, '2026-12')).toBeNull();
  });
  it('고정비 지급일 — 31일 고정비는 2월엔 28일에', () => {
    expect(isPayDay(31, '2027-02-28')).toBe(true);
    expect(isPayDay(25, '2027-01-25')).toBe(true);
    expect(isPayDay(25, '2027-01-24')).toBe(false);
  });
});
