import { BookingStatus, StayType } from '../generated/prisma/enums.js';

/**
 * 채널 파트너센터에서 내려받은 예약 엑셀·CSV 를 우리 예약으로 읽는다.
 * 채널마다 칸 이름이 달라서 머리글 낱말로 칸을 찾는다 (예약번호 · 입실 · 금액은 꼭 있어야 함).
 */
export interface SheetBooking {
  reservationNo: string;
  guestName: string;
  roomType: string;
  stayType: StayType;
  checkinDate: string; // YYYY-MM-DD
  checkoutDate: string;
  saleAmount: number;
  discount: number;
  commission: number;
  status: BookingStatus;
  bookedAt: string | null; // YYYY-MM-DD
}

export interface SheetResult {
  items: SheetBooking[];
  /** 읽지 못한 줄 — 엑셀 줄 번호(1부터)와 까닭 */
  skipped: { row: number; reason: string }[];
  /** 찾지 못한 꼭 필요한 칸 — 있으면 items 는 비어 있다 */
  missing: string[];
}

type Field =
  | 'reservationNo'
  | 'guestName'
  | 'roomType'
  | 'stayType'
  | 'checkin'
  | 'checkout'
  | 'sale'
  | 'discount'
  | 'commission'
  | 'status'
  | 'bookedAt';

/**
 * 먼저 맞는 것부터 — '할인금액' 이 판매가로 잡히지 않게 할인·수수료가 앞,
 * '객실료' · '객실금액' 이 객실 이름으로 잡히지 않게 금액이 객실보다 앞
 */
const HEADERS: [Field, string[]][] = [
  ['discount', ['할인', 'discount', 'coupon', '쿠폰']],
  ['commission', ['수수료', 'commission']],
  [
    'sale',
    ['판매가', '판매금액', '결제금액', '객실료', '매출', '금액', '요금', '가격', 'amount', 'price', 'total', 'revenue'],
  ],
  ['bookedAt', ['예약일', '예약시간', '예약일시', '주문일', 'bookedat', 'bookingdate', 'createdat']],
  ['reservationNo', ['예약번호', '주문번호', '예약코드', 'reservation', 'bookingid', 'bookingno', 'confirmation']],
  ['checkout', ['퇴실', '체크아웃', 'checkout', 'check-out', 'departure']],
  ['checkin', ['입실', '체크인', '이용일', '숙박일', 'checkin', 'check-in', 'arrival']],
  ['guestName', ['예약자', '투숙객', '고객명', '이용자', '고객', 'guest', '성명', '이름']],
  ['roomType', ['객실', '상품', '룸', 'room']],
  ['status', ['상태', 'status']],
  ['stayType', ['숙박유형', '이용유형', '대실', '구분', '유형']],
];

const REQUIRED: [Field, string][] = [
  ['reservationNo', '예약번호'],
  ['checkin', '입실일'],
  ['sale', '금액'],
];

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

function fieldOf(header: string): Field | null {
  const h = norm(header);
  if (!h) return null;
  for (const [field, words] of HEADERS) if (words.some((w) => h.includes(norm(w)))) return field;
  return null;
}

/** 머리글 줄 — 앞쪽 10줄 중 칸이 가장 많이 맞는 줄 (안내 문구가 위에 있는 파일이 있다) */
function findHeader(rows: string[][]): { index: number; cols: Partial<Record<Field, number>> } {
  let best = { index: -1, cols: {} as Partial<Record<Field, number>>, score: 0 };
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cols: Partial<Record<Field, number>> = {};
    rows[i].forEach((cell, c) => {
      const f = fieldOf(cell);
      if (f && cols[f] === undefined) cols[f] = c;
    });
    const score = Object.keys(cols).length;
    if (score > best.score) best = { index: i, cols, score };
  }
  return best;
}

/** 2026-11-03 · 2026.11.03 · 2026/11/3 · 20261103 · 2026-11-03 15:00 · 엑셀 날짜 숫자 */
export function toDate(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  let m = /^(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/.exec(s);
  if (!m) m = /^(\d{4})(\d{2})(\d{2})(?:\D|$)/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const date = new Date(Date.UTC(y, mo - 1, d));
    if (date.getUTCMonth() !== mo - 1) return null;
    return date.toISOString().slice(0, 10);
  }
  // 엑셀 날짜 숫자 (1900 기준) — 셀 서식이 날짜가 아닌 채로 저장된 파일
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n > 30000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);
  }
  return null;
}

/** "120,000원" · "₩120000" · "-5,000" → 숫자. 못 읽으면 null */
export function toAmount(v: string): number | null {
  const s = v.replace(/[,\s원₩]/g, '').replace(/^KRW/i, '');
  if (!s) return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s));
}

/** 이름 가운데를 가린다 — 홍길동 → 홍*동, 김철 → 김*, John Smith → J*** S**** */
export function maskName(name: string): string {
  const n = name.trim();
  if (!n) return '-';
  if (n.includes('*')) return n; // 채널이 이미 가린 이름
  if (/^[가-힣]+$/.test(n)) {
    if (n.length <= 2) return `${n[0]}*`;
    return n[0] + '*'.repeat(n.length - 2) + n[n.length - 1];
  }
  return n
    .split(/\s+/)
    .map((w) => w[0] + '*'.repeat(Math.max(0, w.length - 1)))
    .join(' ');
}

const addDays = (ymd: string, d: number) => {
  const t = new Date(`${ymd}T00:00:00.000Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};

export const MAX_SHEET_ROWS = 5000;

export function readBookingSheet(rows: string[][]): SheetResult {
  const { index, cols } = findHeader(rows);
  const missing = REQUIRED.filter(([f]) => cols[f] === undefined).map(([, label]) => label);
  if (index < 0 || missing.length) {
    return { items: [], skipped: [], missing: missing.length ? missing : REQUIRED.map(([, l]) => l) };
  }
  const cell = (r: string[], f: Field) => (cols[f] === undefined ? '' : (r[cols[f]] ?? '').trim());
  const items: SheetBooking[] = [];
  const skipped: SheetResult['skipped'] = [];
  const seen = new Set<string>();
  for (let i = index + 1; i < rows.length && items.length < MAX_SHEET_ROWS; i++) {
    const r = rows[i];
    if (r.every((c) => !c.trim())) continue;
    const rowNo = i + 1;
    const reservationNo = cell(r, 'reservationNo');
    // 합계 줄 같은 것 — 예약번호가 없으면 조용히 건너뛰지 않고 알려 준다
    if (!reservationNo) {
      skipped.push({ row: rowNo, reason: '예약번호가 비어 있어요' });
      continue;
    }
    if (seen.has(reservationNo)) {
      skipped.push({ row: rowNo, reason: `같은 예약번호(${reservationNo})가 위에 있어요` });
      continue;
    }
    const checkin = toDate(cell(r, 'checkin'));
    if (!checkin) {
      skipped.push({ row: rowNo, reason: '입실일을 읽지 못했어요' });
      continue;
    }
    const sale = toAmount(cell(r, 'sale'));
    if (sale === null || sale < 0) {
      skipped.push({ row: rowNo, reason: '금액을 읽지 못했어요' });
      continue;
    }
    const typeText = cell(r, 'stayType');
    const out = toDate(cell(r, 'checkout'));
    const dayuse = /대실|dayuse|day use/i.test(typeText) || (out !== null && out === checkin);
    const checkout = out && out >= checkin ? out : addDays(checkin, dayuse ? 0 : 1);
    const statusText = cell(r, 'status');
    const status = /취소|cancel|환불/i.test(statusText)
      ? BookingStatus.CANCELLED
      : /노쇼|no.?show|불참/i.test(statusText)
        ? BookingStatus.NOSHOW
        : BookingStatus.CONFIRMED;
    seen.add(reservationNo);
    items.push({
      reservationNo: reservationNo.slice(0, 80),
      guestName: maskName(cell(r, 'guestName')).slice(0, 40),
      roomType: (cell(r, 'roomType') || '객실').slice(0, 80),
      stayType: dayuse ? StayType.DAYUSE : StayType.OVERNIGHT,
      checkinDate: checkin,
      checkoutDate: checkout,
      saleAmount: sale,
      discount: Math.abs(toAmount(cell(r, 'discount')) ?? 0),
      commission: Math.abs(toAmount(cell(r, 'commission')) ?? 0),
      status,
      bookedAt: toDate(cell(r, 'bookedAt')),
    });
  }
  return { items, skipped, missing: [] };
}

/** CSV 한 덩어리 → 줄 · 칸 (따옴표 안의 쉼표 · 줄바꿈 처리) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  const sep = text.split('\n', 1)[0].includes('\t') && !text.split('\n', 1)[0].includes(',') ? '\t' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += ch;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

/** 엑셀에서 저장한 CSV 는 한글이 EUC-KR(CP949) 인 경우가 많다 */
export function decodeText(buf: Buffer): string {
  const utf8 = buf.toString('utf8').replace(/^\uFEFF/, '');
  if (!utf8.includes('\uFFFD')) return utf8;
  try {
    return new TextDecoder('euc-kr').decode(buf);
  } catch {
    return utf8;
  }
}
