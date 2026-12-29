import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { Errors } from '../common/errors/app-error.js';
import { dateOnly } from '../common/utils/dates.js';
import { CHANNEL_CATALOG } from '../connectors/catalog.js';
import type { Channel } from '../generated/prisma/enums.js';
import { EventsService } from '../events/events.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decodeText, MAX_SHEET_ROWS, parseCsv, readBookingSheet } from './booking-sheet.js';

/** 엑셀 셀 값 → 글자 (날짜는 YYYY-MM-DD, 수식은 결과값) */
function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return String(v.text);
    return '';
  }
  return typeof v === 'number' || typeof v === 'boolean' ? String(v) : v;
}

/**
 * 채널 파트너센터의 예약 엑셀·CSV 올리기 — 채널 자동 연동이 열리기 전에 매출장부를 채운다.
 * 같은 채널 · 예약번호는 덮어쓴다 (다시 올려도 두 번 잡히지 않음).
 */
@Injectable()
export class BookingImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  async rows(file: { buffer: Buffer; originalname: string }): Promise<string[][]> {
    const name = file.originalname.toLowerCase();
    if (name.endsWith('.csv') || name.endsWith('.txt') || name.endsWith('.tsv')) {
      return parseCsv(decodeText(file.buffer));
    }
    if (!name.endsWith('.xlsx')) throw Errors.sheetType();
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(file.buffer as unknown as ArrayBuffer);
    } catch {
      throw Errors.sheetType();
    }
    const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
    if (!ws) return [];
    const out: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      if (n > MAX_SHEET_ROWS + 20) return;
      const values = row.values as ExcelJS.CellValue[]; // 1부터
      const cells: string[] = [];
      for (let c = 1; c < values.length; c++) cells.push(cellText(values[c]));
      out[n - 1] = cells;
    });
    for (let i = 0; i < out.length; i++) out[i] ??= [];
    return out;
  }

  async import(
    propertyId: string,
    channel: Channel,
    file: { buffer: Buffer; originalname: string },
    userId: string,
    dryRun = false,
  ) {
    const sheet = readBookingSheet(await this.rows(file));
    if (sheet.missing.length) throw Errors.sheetColumns(sheet.missing);
    const existing = new Set(
      (
        await this.prisma.booking.findMany({
          where: { propertyId, channel, reservationNo: { in: sheet.items.map((b) => b.reservationNo) } },
          select: { reservationNo: true },
        })
      ).map((b) => b.reservationNo),
    );
    const summary = {
      channel,
      channelName: CHANNEL_CATALOG[channel].name,
      created: sheet.items.filter((b) => !existing.has(b.reservationNo)).length,
      updated: sheet.items.filter((b) => existing.has(b.reservationNo)).length,
      cancelled: sheet.items.filter((b) => b.status !== 'CONFIRMED').length,
      sales: sheet.items.filter((b) => b.status === 'CONFIRMED').reduce((s, b) => s + b.saleAmount, 0),
      from: sheet.items.reduce<string | null>((m, b) => (!m || b.checkinDate < m ? b.checkinDate : m), null),
      to: sheet.items.reduce<string | null>((m, b) => (!m || b.checkinDate > m ? b.checkinDate : m), null),
      skipped: sheet.skipped.slice(0, 20),
      skippedCount: sheet.skipped.length,
      dryRun,
    };
    if (dryRun || sheet.items.length === 0) return summary;
    const upserts = sheet.items.map((b) => {
      const data = {
        guestName: b.guestName,
        roomType: b.roomType,
        stayType: b.stayType,
        checkinDate: dateOnly(b.checkinDate),
        checkoutDate: dateOnly(b.checkoutDate),
        saleAmount: b.saleAmount,
        discount: b.discount,
        commission: b.commission,
        status: b.status,
        bookedAt: new Date(`${b.bookedAt ?? b.checkinDate}T00:00:00+09:00`),
      };
      return this.prisma.booking.upsert({
        where: { propertyId_channel_reservationNo: { propertyId, channel, reservationNo: b.reservationNo } },
        create: { propertyId, channel, reservationNo: b.reservationNo, ...data },
        update: data,
      });
    });
    for (let i = 0; i < upserts.length; i += 500) await this.prisma.$transaction(upserts.slice(i, i + 500));
    await this.events.record('BOOKING_IMPORT', {
      userId,
      propertyId,
      meta: { channel, created: summary.created, updated: summary.updated },
    });
    return summary;
  }
}
