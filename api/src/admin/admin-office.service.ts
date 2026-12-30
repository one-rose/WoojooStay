import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Errors } from '../common/errors/app-error.js';
import { addDaysIso, dateOnly, kstDate } from '../common/utils/dates.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { smsUsageToday } from '../sms/sms-guard.js';
import { ACTIVATION_LABEL, ACTIVATION_STEPS, PilotService } from './pilot.service.js';

const WEEKS = 12;
/** 한 번에 보낼 수 있는 공지 업장 수 — 실수로 큰 발송이 나가지 않게 'ALL' 이 아니면 이만큼까지 */
export const MAX_NOTICE_PROPERTIES = 500;

/** 'YYYY-MM-DD' 의 그 주 월요일 */
const mondayOf = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  return addDaysIso(iso, -wd);
};

/**
 * 운영자 백오피스 — 대시보드 · 회원 · 구독·결제 · 공지 · 활동 기록.
 * 업장 목록·상세 · 실증 · 연락할 곳 · 연동 오류 · 문의는 AdminService · PilotService.
 */
@Injectable()
export class AdminOfficeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pilot: PilotService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // ─── 대시보드 ──────────────────────────────────────────
  async dashboard(now = new Date()) {
    const today = kstDate(now);
    const thisMonday = mondayOf(today);
    const from = addDaysIso(thisMonday, -7 * (WEEKS - 1));
    const fromDate = new Date(`${from}T00:00:00+09:00`);
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const in7 = dateOnly(addDaysIso(today, 7));

    const [
      properties,
      users,
      newProperties,
      newUsers,
      subs,
      issues,
      newInquiries,
      failedPayments,
      trialsEnding,
      weeklyProps,
      weeklyUsers,
      weeklyPaid,
      activeUsers7,
      allIds,
      attention,
    ] = await Promise.all([
      this.prisma.property.count(),
      this.prisma.user.count(),
      this.prisma.property.count({ where: { createdAt: { gte: weekAgo } } }),
      this.prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
      this.prisma.subscription.findMany({
        select: { propertyId: true, status: true, plan: { select: { monthlyPrice: true } } },
      }),
      this.prisma.channelConnection.count({ where: { status: { in: ['AUTH_EXPIRED', 'ERROR'] } } }),
      this.prisma.inquiry.count({ where: { status: 'NEW' } }),
      this.prisma.payment.count({
        where: { status: 'FAILED', paidAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
      }),
      this.prisma.subscription.findMany({
        where: { status: 'TRIAL', trialEndsAt: { gte: dateOnly(today), lte: in7 } },
        distinct: ['propertyId'],
        select: { propertyId: true },
      }),
      this.weekly('wj_property', fromDate),
      this.weekly('wj_user', fromDate),
      this.prisma.$queryRaw<{ week: Date; amount: bigint }[]>(Prisma.sql`
        SELECT date_trunc('week', paid_at AT TIME ZONE 'Asia/Seoul') AS week, SUM(pay_amount)::bigint AS amount
        FROM wj_payment WHERE status = 'PAID' AND paid_at >= ${fromDate}
        GROUP BY 1`),
      this.prisma.user.count({ where: { lastLoginAt: { gte: weekAgo } } }),
      this.prisma.property.findMany({ select: { id: true } }),
      this.pilot.attention(now),
    ]);
    const [serverErrors, sms] = await Promise.all([
      this.prisma.errorIssue.count({ where: { resolvedAt: null } }),
      smsUsageToday(this.prisma, this.config.get('SMS_GLOBAL_DAILY_LIMIT', { infer: true })),
    ]);

    // 업장별 구독 상태 — 유료(하나라도 ACTIVE) · 체험만 · 연체
    const byProp = new Map<string, Set<string>>();
    let mrr = 0;
    for (const s of subs) {
      (byProp.get(s.propertyId) ?? byProp.set(s.propertyId, new Set()).get(s.propertyId)!).add(s.status);
      if (s.status === 'ACTIVE') mrr += s.plan.monthlyPrice;
    }
    const paying = [...byProp.values()].filter((v) => v.has('ACTIVE')).length;
    const trial = [...byProp.values()].filter((v) => !v.has('ACTIVE') && v.has('TRIAL')).length;
    const pastDue = [...byProp.values()].filter((v) => v.has('PAST_DUE')).length;

    // 활성화 단계 — 단계마다 마친 업장 수
    const act = await this.pilot.activation(allIds.map((p) => p.id));
    const funnel = ACTIVATION_STEPS.map((key) => ({
      key,
      label: ACTIVATION_LABEL[key],
      count: [...act.values()].filter((a) => a.steps.find((s) => s.key === key)?.done).length,
    }));

    const weeks = Array.from({ length: WEEKS }, (_, i) => addDaysIso(from, i * 7));
    const pick = (rows: { week: Date; count?: bigint; amount?: bigint }[], w: string, k: 'count' | 'amount') =>
      Number(rows.find((r) => r.week.toISOString().slice(0, 10) === w)?.[k] ?? 0);
    return {
      today,
      kpi: {
        properties,
        newProperties,
        users,
        newUsers,
        activeUsers7,
        paying,
        trial,
        pastDue,
        mrr,
      },
      trend: weeks.map((w) => ({
        week: w,
        properties: pick(weeklyProps, w, 'count'),
        users: pick(weeklyUsers, w, 'count'),
        paid: pick(weeklyPaid, w, 'amount'),
      })),
      funnel,
      todo: {
        attention: attention.items.length,
        syncIssues: issues,
        newInquiries,
        failedPayments,
        trialsEnding: trialsEnding.length,
        serverErrors,
        smsNearLimit: sms.sent >= sms.reserveFrom,
      },
    };
  }

  // ─── 문자 발송 기록 · 서버 오류 ─────────────────────────
  /** 문자 발송 기록 — 최근 n일 (기본 7일), 종류·결과로 거르기. 번호는 끝 4자리만 있다 */
  async smsLog(q: { days?: number; kind?: string; status?: string }) {
    const days = Math.min(Math.max(q.days ?? 7, 1), 90);
    const since = new Date(`${addDaysIso(kstDate(), -(days - 1))}T00:00:00+09:00`);
    const where: Prisma.SmsMessageWhereInput = {
      createdAt: { gte: since },
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.status ? { status: q.status } : {}),
    };
    const [items, byDay, today] = await Promise.all([
      this.prisma.smsMessage.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 }),
      this.prisma.$queryRaw<{ day: Date; kind: string; status: string; n: bigint }[]>(Prisma.sql`
        SELECT date_trunc('day', created_at AT TIME ZONE 'Asia/Seoul') AS day, sms_kind AS kind, send_status AS status, COUNT(*)::bigint AS n
        FROM wj_sms_message WHERE created_at >= ${since} GROUP BY 1, 2, 3`),
      smsUsageToday(this.prisma, this.config.get('SMS_GLOBAL_DAILY_LIMIT', { infer: true })),
    ]);
    const daysList = Array.from({ length: days }, (_, i) => addDaysIso(kstDate(), -(days - 1 - i)));
    return {
      today,
      days: daysList.map((d) => {
        const rows = byDay.filter((r) => r.day.toISOString().slice(0, 10) === d);
        const sum = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((a, r) => a + Number(r.n), 0);
        return {
          day: d,
          sent: sum((r) => r.status === 'SENT'),
          failed: sum((r) => r.status === 'FAILED'),
          blocked: sum((r) => r.status === 'BLOCKED'),
        };
      }),
      items: items.map((m) => ({
        id: m.id,
        kind: m.kind,
        channel: m.channel,
        phoneTail: m.phoneTail,
        status: m.status,
        error: m.error,
        createdAt: m.createdAt,
      })),
    };
  }

  /** 서버 오류 — 해결 안 된 것 먼저, 최근 난 순 */
  async errorIssues(showResolved = false) {
    const items = await this.prisma.errorIssue.findMany({
      where: showResolved ? {} : { resolvedAt: null },
      orderBy: [{ lastAt: 'desc' }],
      take: 200,
    });
    return { items };
  }

  async resolveError(id: string) {
    const e = await this.prisma.errorIssue.findUnique({ where: { id } });
    if (!e) throw Errors.notFound('오류');
    return this.prisma.errorIssue.update({ where: { id }, data: { resolvedAt: new Date() } });
  }

  /** 주별 새로 생긴 수 (한국 시간 월요일 기준) */
  private weekly(table: 'wj_property' | 'wj_user', from: Date) {
    return this.prisma.$queryRaw<{ week: Date; count: bigint }[]>(Prisma.sql`
      SELECT date_trunc('week', created_at AT TIME ZONE 'Asia/Seoul') AS week, COUNT(*)::bigint AS count
      FROM ${Prisma.raw(table)} WHERE created_at >= ${from} GROUP BY 1`);
  }

  // ─── 회원 ──────────────────────────────────────────────
  async users(q?: string, filter?: 'owner' | 'staff' | 'dormant' | 'social') {
    const text = q?.trim();
    const digits = text?.replace(/\D/g, '') ?? '';
    const dormantBefore = new Date(Date.now() - 30 * 86_400_000);
    const where: Prisma.UserWhereInput = {
      ...(text
        ? {
            OR: [
              { name: { contains: text, mode: 'insensitive' } },
              ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
              { email: { contains: text, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(filter === 'owner' ? { memberships: { some: { role: 'OWNER' as const } } } : {}),
      ...(filter === 'staff' ? { memberships: { some: { role: { in: ['MANAGER', 'STAFF'] as const } } } } : {}),
      ...(filter === 'dormant' ? { OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: dormantBefore } }] } : {}),
      ...(filter === 'social' ? { socials: { some: {} } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 300,
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          createdAt: true,
          lastLoginAt: true,
          marketingAgreedAt: true,
          passwordHash: true,
          socials: { select: { provider: true } },
          memberships: {
            orderBy: { createdAt: 'asc' },
            select: { role: true, property: { select: { id: true, name: true } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      total,
      items: rows.map((u) => ({
        id: u.id,
        name: u.name,
        phone: u.phone,
        email: u.email,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        marketing: !!u.marketingAgreedAt,
        /** 가입 경로 — 소셜이 있으면 그것, 비밀번호만 있으면 휴대폰 */
        logins: [...u.socials.map((s) => s.provider), ...(u.passwordHash ? ['PHONE' as const] : [])],
        memberships: u.memberships.map((m) => ({
          role: m.role,
          propertyId: m.property.id,
          propertyName: m.property.name,
        })),
      })),
    };
  }

  // ─── 구독 · 결제 ───────────────────────────────────────
  async billing(now = new Date()) {
    const today = kstDate(now);
    const [plans, subs, payments, trialsEnding] = await Promise.all([
      this.prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.subscription.groupBy({ by: ['planCode', 'status'], _count: { _all: true } }),
      this.prisma.payment.findMany({
        orderBy: { paidAt: 'desc' },
        take: 200,
        include: { property: { select: { id: true, name: true } } },
      }),
      this.prisma.subscription.findMany({
        where: { status: 'TRIAL', trialEndsAt: { gte: dateOnly(today), lte: dateOnly(addDaysIso(today, 14)) } },
        orderBy: { trialEndsAt: 'asc' },
        include: { property: { select: { id: true, name: true } }, plan: { select: { name: true } } },
      }),
    ]);
    const count = (code: string, status: string) =>
      subs.find((s) => s.planCode === code && s.status === status)?._count._all ?? 0;
    const month = today.slice(0, 7);
    const thisMonth = payments.filter((p) => p.paidAt.toISOString().slice(0, 7) === month);
    return {
      plans: plans.map((p) => ({
        code: p.code,
        name: p.name,
        monthlyPrice: p.monthlyPrice,
        isAvailable: p.isAvailable,
        trial: count(p.code, 'TRIAL'),
        active: count(p.code, 'ACTIVE'),
        pastDue: count(p.code, 'PAST_DUE'),
        cancelled: count(p.code, 'CANCELLED'),
        mrr: count(p.code, 'ACTIVE') * p.monthlyPrice,
      })),
      month: {
        paid: thisMonth.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0),
        failed: thisMonth.filter((p) => p.status === 'FAILED').length,
        refunded: thisMonth.filter((p) => p.status === 'REFUNDED').reduce((s, p) => s + p.amount, 0),
      },
      payments: payments.map((p) => ({
        id: p.id,
        property: p.property,
        billedMonth: p.billedMonth,
        description: p.description,
        amount: p.amount,
        status: p.status,
        paidAt: p.paidAt,
      })),
      trialsEnding: trialsEnding.map((s) => ({
        property: s.property,
        planName: s.plan.name,
        trialEndsAt: s.trialEndsAt,
      })),
    };
  }

  // ─── 공지 ──────────────────────────────────────────────
  async announcements() {
    const rows = await this.prisma.announcement.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { admin: { select: { name: true } } },
    });
    return rows.map((a) => ({
      id: a.id,
      text: a.text,
      link: a.link,
      target: a.target,
      propertyCount: a.propertyCount,
      admin: a.admin?.name ?? null,
      createdAt: a.createdAt,
    }));
  }

  /** 공지 보내기 — 업장마다 사장님 · 매니저에게 알림. 'ALL' 은 지금 있는 모든 업장 */
  async sendAnnouncement(
    adminId: string,
    input: { text: string; link?: string; target: 'ALL' | 'SELECTED'; propertyIds?: string[] },
  ) {
    const text = input.text.trim();
    if (text.length < 2) throw Errors.badInput('공지 내용을 넣어 주세요.');
    const link = input.link?.trim() || undefined;
    if (link && !/^\/app(\/|$|\?)/.test(link))
      throw Errors.badInput('바로가기는 /app 으로 시작하는 주소만 넣을 수 있어요.');
    let ids: string[];
    if (input.target === 'ALL') {
      ids = (await this.prisma.property.findMany({ select: { id: true } })).map((p) => p.id);
    } else {
      const want = [...new Set(input.propertyIds ?? [])];
      if (want.length === 0) throw Errors.badInput('공지를 받을 업장을 골라 주세요.');
      if (want.length > MAX_NOTICE_PROPERTIES)
        throw Errors.badInput(`한 번에 ${MAX_NOTICE_PROPERTIES}곳까지 고를 수 있어요.`);
      ids = (await this.prisma.property.findMany({ where: { id: { in: want } }, select: { id: true } })).map(
        (p) => p.id,
      );
      if (ids.length !== want.length) throw Errors.notFound('업장');
    }
    const row = await this.prisma.announcement.create({
      data: {
        adminId,
        text,
        link,
        target: input.target,
        propertyIds: input.target === 'ALL' ? [] : ids,
        propertyCount: ids.length,
      },
    });
    for (const id of ids) await this.notifications.notifyProperty(id, 'NOTICE', `[우주스테이 공지] ${text}`, link);
    return { id: row.id, target: row.target, propertyCount: row.propertyCount, createdAt: row.createdAt };
  }

  // ─── 활동 기록 ─────────────────────────────────────────
  async audit(adminId?: string, before?: string) {
    const rows = await this.prisma.adminAuditLog.findMany({
      where: {
        ...(adminId ? { adminId } : {}),
        ...(before ? { createdAt: { lt: new Date(before) } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 101,
      include: { admin: { select: { name: true, loginId: true } } },
    });
    const more = rows.length > 100;
    const items = rows.slice(0, 100);
    return {
      items: items.map((r) => ({
        id: r.id,
        action: r.action,
        summary: r.summary,
        targetType: r.targetType,
        targetId: r.targetId,
        admin: r.admin ? { name: r.admin.name, loginId: r.admin.loginId } : null,
        createdAt: r.createdAt,
      })),
      next: more ? items[items.length - 1].createdAt.toISOString() : null,
    };
  }

  /** 업장 상세에 붙일 최근 30일 사용 — 기능별 횟수 */
  async propertyUsage(propertyId: string, now = new Date()) {
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const rows = await this.prisma.usageEvent.groupBy({
      by: ['kind'],
      where: { propertyId, createdAt: { gte: since } },
      _count: { _all: true },
      orderBy: { _count: { kind: 'desc' } },
      take: 12,
    });
    const days = await this.prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`
      SELECT COUNT(DISTINCT (created_at AT TIME ZONE 'Asia/Seoul')::date)::bigint AS n
      FROM wj_usage_event WHERE property_id = ${propertyId}::uuid AND created_at >= ${since}`);
    return { days: Number(days[0]?.n ?? 0), kinds: rows.map((r) => ({ kind: r.kind, count: r._count._all })) };
  }
}
