import { Injectable } from '@nestjs/common';
import { Errors } from '../common/errors/app-error.js';
import { addDaysIso, addMonths, dateOnly, isoDay, kstMonth, monthStart } from '../common/utils/dates.js';
import { ShiftCategory, ShiftType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** 화면 팔레트 — 이 이름만 받는다 */
export const SHIFT_COLORS = ['navy', 'blue', 'teal', 'green', 'amber', 'orange', 'rose', 'violet', 'gray'] as const;
export type ShiftColor = (typeof SHIFT_COLORS)[number];

/** 처음 근무표를 열면 만들어 두는 종류 — 예전 주간 · 야간 · 휴무와 같다 */
const DEFAULT_KINDS = [
  { name: '주간', short: '주간', color: 'blue', category: ShiftCategory.WORK, startTime: '09:00', endTime: '18:00' },
  { name: '야간', short: '야간', color: 'violet', category: ShiftCategory.WORK, startTime: '22:00', endTime: '09:00' },
  { name: '휴무', short: '휴무', color: 'gray', category: ShiftCategory.OFF, startTime: null, endTime: null },
] as const;

/** 한 번에 저장할 수 있는 칸 수 (한 달 × 직원 여러 명을 칠해도 넉넉하게) */
export const MAX_BULK_CELLS = 600;
const MAX_KINDS = 20;

export interface KindInput {
  name: string;
  short: string;
  color: string;
  category: ShiftCategory;
  startTime?: string | null;
  endTime?: string | null;
}

export interface CellInput {
  employeeId: string;
  workDate: string;
  /** null 이면 칸을 비운다 (미정) */
  kindId: string | null;
  note?: string | null;
}

/**
 * 앱 · 출근 확인이 쓰는 큰 구분 — 쉬는 날은 OFF, 근무는 시작 시각으로 낮(17시 전) · 밤.
 * 24시간(10:00~10:00)은 낮.
 */
export function shiftTypeOf(kind: { category: ShiftCategory; startTime: string | null }): ShiftType {
  if (kind.category === ShiftCategory.OFF) return ShiftType.OFF;
  const h = kind.startTime ? Number(kind.startTime.slice(0, 2)) : 9;
  return h >= 17 || h < 5 ? ShiftType.NIGHT : ShiftType.DAY;
}

/** 근무 시간 (시간) — 끝이 시작보다 이르거나 같으면 다음 날까지 */
export function kindHours(kind: { startTime: string | null; endTime: string | null }): number | null {
  if (!kind.startTime || !kind.endTime) return null;
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let d = m(kind.endTime) - m(kind.startTime);
  if (d <= 0) d += 24 * 60;
  return Math.round((d / 60) * 10) / 10;
}

const view = (k: {
  id: string;
  name: string;
  short: string;
  color: string;
  category: ShiftCategory;
  startTime: string | null;
  endTime: string | null;
  sortOrder: number;
  archivedAt: Date | null;
}) => ({
  id: k.id,
  name: k.name,
  short: k.short,
  color: k.color,
  category: k.category,
  startTime: k.startTime,
  endTime: k.endTime,
  hours: kindHours(k),
  sortOrder: k.sortOrder,
  archived: k.archivedAt !== null,
});

/**
 * 근무표 (F5-03) — 업장이 근무 종류를 정하고, 한 달을 날짜 × 직원 표로 짠다.
 * 칸마다 근무 종류 + 메모(동행하는 신입 이름 등). 달마다 특이사항.
 */
@Injectable()
export class ScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  /** 근무 종류 — 처음이면 주간 · 야간 · 휴무를 만들어 둔다 */
  async kinds(propertyId: string, includeArchived = false) {
    let rows = await this.prisma.shiftKind.findMany({
      where: { propertyId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    if (rows.length === 0) {
      await this.prisma.shiftKind.createMany({
        data: DEFAULT_KINDS.map((k, i) => ({ propertyId, ...k, sortOrder: i })),
      });
      rows = await this.prisma.shiftKind.findMany({
        where: { propertyId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
    }
    return rows.filter((k) => includeArchived || !k.archivedAt).map(view);
  }

  private normalize(input: KindInput) {
    const name = input.name.trim();
    const short = input.short.trim() || name.slice(0, 2);
    if (!name || name.length > 20) throw Errors.badInput('근무 이름은 1~20자로 넣어 주세요.');
    if (short.length > 4) throw Errors.badInput('표에 보일 글자는 4자까지예요.');
    if (!(SHIFT_COLORS as readonly string[]).includes(input.color)) throw Errors.badInput('색을 골라 주세요.');
    const off = input.category === ShiftCategory.OFF;
    const startTime = off ? null : (input.startTime ?? null);
    const endTime = off ? null : (input.endTime ?? null);
    if (!off && (!startTime || !endTime)) throw Errors.badInput('근무 시작·끝 시각을 넣어 주세요.');
    return { name, short, color: input.color, category: input.category, startTime, endTime };
  }

  async createKind(propertyId: string, input: KindInput) {
    const data = this.normalize(input);
    const list = await this.kinds(propertyId);
    if (list.length >= MAX_KINDS) throw Errors.badInput(`근무 종류는 ${MAX_KINDS}개까지 만들 수 있어요.`);
    if (list.some((k) => k.name === data.name)) throw Errors.badInput('같은 이름의 근무 종류가 있어요.');
    const k = await this.prisma.shiftKind.create({
      data: { propertyId, ...data, sortOrder: Math.max(-1, ...list.map((x) => x.sortOrder)) + 1 },
    });
    return view(k);
  }

  private async kind(propertyId: string, id: string) {
    const k = await this.prisma.shiftKind.findFirst({ where: { id, propertyId } });
    if (!k) throw Errors.notFound('근무 종류');
    return k;
  }

  /** 바꾸면 이미 짠 칸의 큰 구분(낮·밤·휴무)도 같이 맞춘다 */
  async updateKind(propertyId: string, id: string, input: KindInput) {
    await this.kind(propertyId, id);
    const data = this.normalize(input);
    const dup = await this.prisma.shiftKind.findFirst({
      where: { propertyId, name: data.name, archivedAt: null, NOT: { id } },
    });
    if (dup) throw Errors.badInput('같은 이름의 근무 종류가 있어요.');
    const [k] = await this.prisma.$transaction([
      this.prisma.shiftKind.update({ where: { id }, data }),
      this.prisma.workShift.updateMany({ where: { kindId: id }, data: { shiftType: shiftTypeOf(data) } }),
    ]);
    return view(k);
  }

  /** 지우기 — 쓴 적 없으면 바로 지우고, 쓴 칸이 있으면 숨긴다 (지난 근무표는 그대로) */
  async removeKind(propertyId: string, id: string) {
    await this.kind(propertyId, id);
    const used = await this.prisma.workShift.count({ where: { kindId: id } });
    if (used === 0) await this.prisma.shiftKind.delete({ where: { id } });
    else await this.prisma.shiftKind.update({ where: { id }, data: { archivedAt: new Date() } });
    return { ok: true, archived: used > 0 };
  }

  /** 순서 바꾸기 — ids 순서대로 */
  async reorderKinds(propertyId: string, ids: string[]) {
    const own = await this.prisma.shiftKind.findMany({ where: { propertyId, id: { in: ids } }, select: { id: true } });
    if (own.length !== new Set(ids).size) throw Errors.notFound('근무 종류');
    await this.prisma.$transaction(
      ids.map((id, i) => this.prisma.shiftKind.update({ where: { id }, data: { sortOrder: i } })),
    );
    return this.kinds(propertyId);
  }

  /**
   * 한 달 근무표 — 날짜 × 직원. 그 달에 재직한 직원만 (입사 전 · 퇴사 뒤 날짜는 막는다).
   * 예전 칸(근무 종류 없이 주간·야간·휴무만)은 같은 구분의 기본 종류로 보여 준다.
   */
  async month(propertyId: string, month = kstMonth()) {
    const from = monthStart(month);
    const to = monthStart(addMonths(month, 1));
    const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
    const dates = Array.from({ length: days }, (_, i) => addDaysIso(month + '-01', i));
    const kinds = await this.kinds(propertyId, true);
    const members = await this.prisma.employee.findMany({
      where: {
        propertyId,
        hiredDate: { lt: to },
        OR: [{ resignedAt: null }, { resignedAt: { gte: from } }],
      },
      orderBy: [{ hiredDate: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, jobRole: true, hiredDate: true, resignedAt: true },
    });
    const [rows, memo] = await Promise.all([
      this.prisma.workShift.findMany({
        where: { employeeId: { in: members.map((m) => m.id) }, workDate: { gte: from, lt: to } },
      }),
      this.prisma.scheduleMemo.findUnique({ where: { propertyId_month: { propertyId, month: from } } }),
    ]);
    // 예전 칸 → 같은 구분의 첫 종류
    const live = kinds.filter((k) => !k.archived);
    const fallback = (t: ShiftType) => live.find((k) => shiftTypeOf(k) === t)?.id ?? null;
    const cells: Record<string, Record<string, { kindId: string | null; note: string | null }>> = {};
    for (const r of rows) {
      (cells[r.employeeId] ??= {})[isoDay(r.workDate)] = {
        kindId: r.kindId ?? fallback(r.shiftType),
        note: r.note,
      };
    }
    return {
      month,
      dates,
      kinds,
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        jobRole: m.jobRole,
        /** 이 날부터 · 이 날까지 칸을 쓸 수 있다 */
        from: isoDay(m.hiredDate),
        until: m.resignedAt ? isoDay(m.resignedAt) : null,
      })),
      cells,
      memo: memo?.body ?? '',
    };
  }

  /** 여러 칸 한 번에 (칠하기 · 드래그) — 하나라도 잘못되면 아무것도 저장하지 않는다 */
  async setCells(propertyId: string, items: CellInput[]) {
    if (items.length === 0) return { saved: 0 };
    if (items.length > MAX_BULK_CELLS) throw Errors.badInput(`한 번에 ${MAX_BULK_CELLS}칸까지 바꿀 수 있어요.`);
    const empIds = [...new Set(items.map((i) => i.employeeId))];
    const employees = await this.prisma.employee.findMany({
      where: { propertyId, id: { in: empIds } },
      select: { id: true, hiredDate: true, resignedAt: true },
    });
    if (employees.length !== empIds.length) throw Errors.notFound('직원');
    const kindIds = [...new Set(items.map((i) => i.kindId).filter((x): x is string => !!x))];
    const kinds = await this.prisma.shiftKind.findMany({ where: { propertyId, id: { in: kindIds } } });
    if (kinds.length !== kindIds.length) throw Errors.notFound('근무 종류');
    if (kinds.some((k) => k.archivedAt)) throw Errors.badInput('지운 근무 종류는 고를 수 없어요.');
    for (const it of items) {
      const e = employees.find((x) => x.id === it.employeeId)!;
      if (it.workDate < isoDay(e.hiredDate) || (e.resignedAt && it.workDate > isoDay(e.resignedAt)))
        throw Errors.badInput('입사 전이나 퇴사 뒤 날짜에는 근무를 넣을 수 없어요.');
    }
    const ops = items.map((it) => {
      const where = { employeeId_workDate: { employeeId: it.employeeId, workDate: dateOnly(it.workDate) } };
      if (!it.kindId) return this.prisma.workShift.deleteMany({ where: where.employeeId_workDate });
      const k = kinds.find((x) => x.id === it.kindId)!;
      const note = it.note?.trim().slice(0, 40) || null;
      const data = { kindId: k.id, shiftType: shiftTypeOf(k), ...(it.note !== undefined ? { note } : {}) };
      return this.prisma.workShift.upsert({
        where,
        create: { employeeId: it.employeeId, workDate: dateOnly(it.workDate), ...data },
        update: data,
      });
    });
    await this.prisma.$transaction(ops);
    return { saved: items.length };
  }

  /** 달 특이사항 — 비우면 지운다 */
  async setMemo(propertyId: string, month: string, body: string) {
    const text = body.trim().slice(0, 2000);
    const key = { propertyId_month: { propertyId, month: monthStart(month) } };
    if (!text) {
      await this.prisma.scheduleMemo.deleteMany({ where: { propertyId, month: monthStart(month) } });
      return { memo: '' };
    }
    await this.prisma.scheduleMemo.upsert({
      where: key,
      create: { propertyId, month: monthStart(month), body: text },
      update: { body: text },
    });
    return { memo: text };
  }
}
