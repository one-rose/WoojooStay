import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { Errors } from '../common/errors/app-error.js';
import { Vault } from '../common/utils/crypto.js';
import { addMonths, dateOnly, isoDay, kstDate, kstMonth, monthStart } from '../common/utils/dates.js';
import type { FixedCost, Vendor, VendorInvoice, VendorPayment } from '../generated/prisma/client.js';
import type { PayMethod, VendorTerms } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BatchPayDto, FixedCostDto, InvoiceDto, PaymentDto, VendorDto } from './vendors.dto.js';

/** 그 달의 마지막 날 (1~31) */
export function lastDayOf(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 그 달에 없는 날(31일 등)은 말일로 */
export function dayIn(month: string, day: number): string {
  return `${month}-${String(Math.min(day, lastDayOf(month))).padStart(2, '0')}`;
}

/** 그 달 매입의 지급 기한 — 월말: 그 달 말일, 매월 N일: 다음 달 N일, 건별·카드: 없음 */
export function dueDate(terms: VendorTerms, payDay: number | null, month: string): string | null {
  if (terms === 'MONTH_END') return dayIn(month, 31);
  if (terms === 'MONTHLY') return dayIn(addMonths(month, 1), payDay ?? 10);
  return null;
}

/** 오늘이 고정비 지급일인가 — 지급일이 그 달에 없으면 말일에 */
export function isPayDay(payDay: number, today: string): boolean {
  const month = today.slice(0, 7);
  return dayIn(month, payDay) === today;
}

const maskAccount = (acct: string) => (acct.length <= 4 ? acct : `***${acct.replace(/-/g, '').slice(-4)}`);

/** 대량이체 파일 한 칸 — 쉼표·따옴표·줄바꿈이 있으면 따옴표로 감싼다 */
const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

@Injectable()
export class VendorsService {
  private readonly vault: Vault;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.vault = new Vault(config.get('CREDENTIALS_KEY', { infer: true }));
  }

  private toVendor(v: Vendor) {
    return {
      id: v.id,
      name: v.name,
      category: v.category,
      contactName: v.contactName,
      phone: v.phone,
      bankName: v.bankName,
      accountMasked: v.accountEnc ? maskAccount(this.vault.decrypt(v.accountEnc)) : null,
      accountHolder: v.accountHolder,
      terms: v.terms,
      payDay: v.payDay,
      memo: v.memo,
      isActive: v.isActive,
    };
  }

  private async own(propertyId: string, id: string) {
    const v = await this.prisma.vendor.findFirst({ where: { id, propertyId } });
    if (!v) throw Errors.notFound('거래처');
    return v;
  }

  /**
   * 거래처 목록 + 그 달 매입 · 지급 · 미지급금.
   * 미지급금은 그 달 말까지 쌓인 확인된 매입 − 지급 (지난 달에 못 준 것도 포함)
   */
  async list(propertyId: string, month = kstMonth()) {
    const from = monthStart(month);
    const to = monthStart(addMonths(month, 1));
    const today = kstDate();
    const [vendors, inv, pay, invTo, payTo, unchecked] = await Promise.all([
      this.prisma.vendor.findMany({ where: { propertyId }, orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }),
      this.prisma.vendorInvoice.groupBy({
        by: ['vendorId'],
        where: { propertyId, isChecked: true, invoiceDate: { gte: from, lt: to } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.vendorPayment.groupBy({
        by: ['vendorId'],
        where: { propertyId, paidDate: { gte: from, lt: to } },
        _sum: { amount: true },
      }),
      this.prisma.vendorInvoice.groupBy({
        by: ['vendorId'],
        where: { propertyId, isChecked: true, invoiceDate: { lt: to } },
        _sum: { amount: true },
      }),
      this.prisma.vendorPayment.groupBy({
        by: ['vendorId'],
        where: { propertyId, paidDate: { lt: to } },
        _sum: { amount: true },
      }),
      this.prisma.vendorInvoice.groupBy({
        by: ['vendorId'],
        where: { propertyId, isChecked: false },
        _count: { _all: true },
      }),
    ]);
    const pick = <T extends { vendorId: string }>(rows: T[], id: string) => rows.find((r) => r.vendorId === id);
    const rows = vendors.map((v) => {
      const unpaid = (pick(invTo, v.id)?._sum.amount ?? 0) - (pick(payTo, v.id)?._sum.amount ?? 0);
      const due = dueDate(v.terms, v.payDay, month);
      return {
        ...this.toVendor(v),
        invoiceCount: pick(inv, v.id)?._count._all ?? 0,
        uncheckedCount: pick(unchecked, v.id)?._count._all ?? 0,
        invoiced: pick(inv, v.id)?._sum.amount ?? 0,
        paid: pick(pay, v.id)?._sum.amount ?? 0,
        unpaid: Math.max(0, unpaid),
        dueDate: due,
        overdue: unpaid > 0 && !!due && due < today,
      };
    });
    return {
      month,
      vendors: rows,
      totals: {
        vendors: vendors.filter((v) => v.isActive).length,
        invoiced: rows.reduce((s, r) => s + r.invoiced, 0),
        invoiceCount: rows.reduce((s, r) => s + r.invoiceCount, 0),
        paid: rows.reduce((s, r) => s + r.paid, 0),
        unpaid: rows.reduce((s, r) => s + r.unpaid, 0),
        unpaidVendors: rows.filter((r) => r.unpaid > 0).length,
        overdue: rows.filter((r) => r.overdue).length,
      },
    };
  }

  /** 한 거래처의 그 달 거래명세서 · 지급 */
  async detail(propertyId: string, id: string, month = kstMonth()) {
    const v = await this.own(propertyId, id);
    const from = monthStart(month);
    const to = monthStart(addMonths(month, 1));
    const [invoices, payments] = await Promise.all([
      this.prisma.vendorInvoice.findMany({
        where: { vendorId: id, OR: [{ invoiceDate: { gte: from, lt: to } }, { isChecked: false }] },
        orderBy: { invoiceDate: 'asc' },
      }),
      this.prisma.vendorPayment.findMany({
        where: { vendorId: id, paidDate: { gte: from, lt: to } },
        orderBy: { paidDate: 'asc' },
      }),
    ]);
    return {
      vendor: this.toVendor(v),
      month,
      invoices: invoices.map((i: VendorInvoice) => ({
        id: i.id,
        date: isoDay(i.invoiceDate),
        amount: i.amount,
        memo: i.memo,
        checked: i.isChecked,
        fromOrder: !!i.orderId,
      })),
      payments: payments.map((p: VendorPayment) => ({
        id: p.id,
        date: isoDay(p.paidDate),
        amount: p.amount,
        method: p.method,
        memo: p.memo,
      })),
    };
  }

  private vendorData(dto: VendorDto) {
    const acct = dto.accountNo?.trim();
    return {
      name: dto.name.trim(),
      category: dto.category,
      contactName: dto.contactName?.trim() || null,
      phone: dto.phone?.trim() || null,
      bankName: dto.bankName?.trim() || null,
      ...(acct === undefined || acct === '' ? {} : { accountEnc: acct === '-' ? null : this.vault.encrypt(acct) }),
      accountHolder: dto.accountHolder?.trim() || null,
      terms: dto.terms,
      payDay: dto.terms === 'MONTHLY' ? (dto.payDay ?? 10) : null,
      memo: dto.memo?.trim() || null,
      ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
    };
  }

  async create(propertyId: string, dto: VendorDto) {
    const name = dto.name.trim();
    if (await this.prisma.vendor.findFirst({ where: { propertyId, name } })) throw Errors.vendorNameTaken(name);
    const v = await this.prisma.vendor.create({ data: { propertyId, ...this.vendorData(dto) } });
    return this.toVendor(v);
  }

  async update(propertyId: string, id: string, dto: VendorDto) {
    await this.own(propertyId, id);
    const name = dto.name.trim();
    if (await this.prisma.vendor.findFirst({ where: { propertyId, name, id: { not: id } } }))
      throw Errors.vendorNameTaken(name);
    const v = await this.prisma.vendor.update({ where: { id }, data: this.vendorData(dto) });
    return this.toVendor(v);
  }

  /** 거래 기록이 있으면 지우지 않고 '거래 안 함'으로 — 지난 장부가 비지 않게 */
  async remove(propertyId: string, id: string) {
    await this.own(propertyId, id);
    const used =
      (await this.prisma.vendorInvoice.count({ where: { vendorId: id } })) +
      (await this.prisma.vendorPayment.count({ where: { vendorId: id } }));
    if (used > 0) {
      await this.prisma.vendor.update({ where: { id }, data: { isActive: false } });
      return { removed: false, deactivated: true };
    }
    await this.prisma.vendor.delete({ where: { id } });
    return { removed: true, deactivated: false };
  }

  /* ── 거래명세서(매입) ── */

  /** 확인된 명세서는 지출로 잡는다. 카드 결제 거래처는 지급도 같이 (명세 = 결제) */
  async addInvoice(propertyId: string, userId: string, vendorId: string, dto: InvoiceDto) {
    const v = await this.own(propertyId, vendorId);
    const checked = dto.checked ?? true;
    return this.prisma.$transaction(async (tx) => {
      const expense = checked
        ? await tx.expense.create({
            data: {
              propertyId,
              expenseDate: dateOnly(dto.date),
              vendor: v.name,
              category: v.category,
              amount: dto.amount,
              memo: dto.memo?.trim() || '거래명세서',
              source: 'VENDOR',
              createdById: userId,
            },
          })
        : null;
      const inv = await tx.vendorInvoice.create({
        data: {
          propertyId,
          vendorId,
          invoiceDate: dateOnly(dto.date),
          amount: dto.amount,
          memo: dto.memo?.trim() || null,
          isChecked: checked,
          expenseId: expense?.id ?? null,
          createdById: userId,
        },
      });
      if (checked && v.terms === 'CARD')
        await tx.vendorPayment.create({
          data: {
            propertyId,
            vendorId,
            paidDate: dateOnly(dto.date),
            amount: dto.amount,
            method: 'CARD',
            createdById: userId,
          },
        });
      return { id: inv.id };
    });
  }

  /** 확인 필요였던 명세서를 확인 → 지출로 */
  async checkInvoice(propertyId: string, userId: string, id: string) {
    const inv = await this.prisma.vendorInvoice.findFirst({ where: { id, propertyId }, include: { vendor: true } });
    if (!inv) throw Errors.notFound('거래명세서');
    if (inv.isChecked) return { ok: true };
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.vendorInvoice.updateMany({ where: { id, isChecked: false }, data: { isChecked: true } });
      if (claimed.count === 0) return;
      const e = await tx.expense.create({
        data: {
          propertyId,
          expenseDate: inv.invoiceDate,
          vendor: inv.vendor.name,
          category: inv.vendor.category,
          amount: inv.amount,
          memo: inv.memo ?? '거래명세서',
          source: 'VENDOR',
          createdById: userId,
        },
      });
      await tx.vendorInvoice.update({ where: { id }, data: { expenseId: e.id } });
    });
    return { ok: true };
  }

  /** 명세서 지우기 — 같이 잡은 지출도 지운다 */
  async removeInvoice(propertyId: string, id: string) {
    const inv = await this.prisma.vendorInvoice.findFirst({ where: { id, propertyId } });
    if (!inv) throw Errors.notFound('거래명세서');
    await this.prisma.$transaction([
      this.prisma.vendorInvoice.delete({ where: { id } }),
      ...(inv.expenseId ? [this.prisma.expense.deleteMany({ where: { id: inv.expenseId, propertyId } })] : []),
    ]);
  }

  /* ── 지급 ── */

  async addPayment(propertyId: string, userId: string, vendorId: string, dto: PaymentDto) {
    await this.own(propertyId, vendorId);
    const p = await this.prisma.vendorPayment.create({
      data: {
        propertyId,
        vendorId,
        paidDate: dateOnly(dto.date),
        amount: dto.amount,
        method: dto.method ?? 'TRANSFER',
        memo: dto.memo?.trim() || null,
        createdById: userId,
      },
    });
    return { id: p.id };
  }

  /** 여러 거래처를 한 번에 지급 처리 (대량이체 뒤) */
  async batchPay(propertyId: string, userId: string, dto: BatchPayDto) {
    const ids = [...new Set(dto.items.map((i) => i.vendorId))];
    const found = await this.prisma.vendor.count({ where: { propertyId, id: { in: ids } } });
    if (found !== ids.length) throw Errors.notFound('거래처');
    await this.prisma.vendorPayment.createMany({
      data: dto.items.map((i) => ({
        propertyId,
        vendorId: i.vendorId,
        paidDate: dateOnly(dto.date),
        amount: i.amount,
        method: 'TRANSFER' as PayMethod,
        memo: '대량이체',
        createdById: userId,
      })),
    });
    return { paid: dto.items.length, amount: dto.items.reduce((s, i) => s + i.amount, 0) };
  }

  async removePayment(propertyId: string, id: string) {
    const r = await this.prisma.vendorPayment.deleteMany({ where: { id, propertyId } });
    if (r.count === 0) throw Errors.notFound('지급 기록');
  }

  /**
   * 은행 대량이체 파일 (CSV, 엑셀에서 열림) — 은행 · 계좌번호 · 예금주 · 금액 · 받는 분 통장 표시.
   * 금액은 지금 미지급금. 계좌가 없는 거래처는 빼고 missing 에 이름을 돌려준다.
   */
  async transferFile(propertyId: string, vendorIds: string[]) {
    const { vendors } = await this.list(propertyId);
    const picked = vendors.filter((v) => vendorIds.includes(v.id) && v.unpaid > 0);
    const full = await this.prisma.vendor.findMany({ where: { propertyId, id: { in: picked.map((v) => v.id) } } });
    const lines = [['은행', '계좌번호', '예금주', '금액', '받는분 통장표시'].join(',')];
    const missing: string[] = [];
    for (const v of picked) {
      const f = full.find((x) => x.id === v.id)!;
      if (!f.accountEnc || !f.bankName) {
        missing.push(v.name);
        continue;
      }
      lines.push(
        [f.bankName, this.vault.decrypt(f.accountEnc), f.accountHolder ?? f.name, v.unpaid, `대금 ${kstMonth()}`]
          .map(csvCell)
          .join(','),
      );
    }
    return { csv: '\uFEFF' + lines.join('\r\n') + '\r\n', count: lines.length - 1, missing };
  }

  /* ── 고정비 ── */

  private toFixed(f: FixedCost, today = kstDate()) {
    const month = today.slice(0, 7);
    const thisDue = dayIn(month, f.payDay);
    return {
      id: f.id,
      name: f.name,
      category: f.category,
      amount: f.amount,
      payDay: f.payDay,
      method: f.method,
      vendorId: f.vendorId,
      isActive: f.isActive,
      /** 다음 지급일 — 이번 달 지급일이 지났거나 이미 넣었으면 다음 달 */
      nextDate:
        thisDue >= today && (!f.lastPostedMonth || isoDay(f.lastPostedMonth).slice(0, 7) !== month)
          ? thisDue
          : dayIn(addMonths(month, 1), f.payDay),
    };
  }

  async fixedList(propertyId: string) {
    const rows = await this.prisma.fixedCost.findMany({
      where: { propertyId },
      orderBy: [{ payDay: 'asc' }, { name: 'asc' }],
    });
    const items = rows.map((r) => this.toFixed(r));
    return { items, monthly: rows.filter((r) => r.isActive).reduce((s, r) => s + r.amount, 0) };
  }

  private fixedData(dto: FixedCostDto) {
    return {
      name: dto.name.trim(),
      category: dto.category,
      amount: dto.amount,
      payDay: dto.payDay,
      method: dto.method ?? 'TRANSFER',
      vendorId: dto.vendorId ?? null,
      ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
    };
  }

  async createFixed(propertyId: string, dto: FixedCostDto) {
    if (dto.vendorId) await this.own(propertyId, dto.vendorId);
    const f = await this.prisma.fixedCost.create({ data: { propertyId, ...this.fixedData(dto) } });
    return this.toFixed(f);
  }

  async updateFixed(propertyId: string, id: string, dto: FixedCostDto) {
    if (!(await this.prisma.fixedCost.findFirst({ where: { id, propertyId } }))) throw Errors.notFound('고정비');
    if (dto.vendorId) await this.own(propertyId, dto.vendorId);
    const f = await this.prisma.fixedCost.update({ where: { id }, data: this.fixedData(dto) });
    return this.toFixed(f);
  }

  async removeFixed(propertyId: string, id: string) {
    const r = await this.prisma.fixedCost.deleteMany({ where: { id, propertyId } });
    if (r.count === 0) throw Errors.notFound('고정비');
  }

  /** 오늘이 지급일인 고정비를 지출로 넣는다 (매일 아침). 같은 달 두 번 넣지 않는다 */
  async postFixedDue(today = kstDate()) {
    const month = today.slice(0, 7);
    const m1 = monthStart(month);
    const due = (await this.prisma.fixedCost.findMany({ where: { isActive: true } })).filter(
      (f) => isPayDay(f.payDay, today) && (!f.lastPostedMonth || f.lastPostedMonth.getTime() !== m1.getTime()),
    );
    let posted = 0;
    for (const f of due) {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.fixedCost.updateMany({
          where: { id: f.id, OR: [{ lastPostedMonth: null }, { lastPostedMonth: { not: m1 } }] },
          data: { lastPostedMonth: m1 },
        });
        if (claimed.count === 0) return;
        const vendor = f.vendorId ? await tx.vendor.findUnique({ where: { id: f.vendorId } }) : null;
        await tx.expense.create({
          data: {
            propertyId: f.propertyId,
            expenseDate: dateOnly(today),
            vendor: vendor?.name ?? f.name,
            category: f.category,
            amount: f.amount,
            memo: `고정비 · ${f.name}`,
            source: 'FIXED',
          },
        });
        posted++;
      });
    }
    return { posted };
  }
}
