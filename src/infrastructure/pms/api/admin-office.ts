import type {
  AdminAnnouncement,
  AdminAudit,
  AdminBilling,
  AdminDashboard,
  AdminErrorIssue,
  AdminOperatorRow,
  AdminSmsLog,
  AdminUsers,
} from "@/core";
import { kstMinute } from "./admin-pilot";
import type {
  ApiAdmin,
  ApiAdminAnnouncement,
  ApiAdminAudit,
  ApiAdminBilling,
  ApiAdminDashboard,
  ApiAdminSms,
  ApiAdminUsers,
  ApiErrorIssue,
} from "./client";

/** 운영자 백오피스 — API 응답을 화면 모양으로 (시각은 한국 시간) */

const ROLE = { OWNER: "owner", MANAGER: "manager", STAFF: "staff" } as const;
const day = (iso: string) => (kstMinute(iso) ?? iso).slice(0, 10);

export const toAdminDashboard = (d: ApiAdminDashboard): AdminDashboard => d;

export function toAdminUsers(d: ApiAdminUsers): AdminUsers {
  return {
    total: d.total,
    items: d.items.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      email: u.email,
      joined: day(u.createdAt),
      lastLoginAt: kstMinute(u.lastLoginAt),
      marketing: u.marketing,
      logins: u.logins,
      memberships: u.memberships.map((m) => ({
        role: ROLE[m.role],
        propertyId: m.propertyId,
        propertyName: m.propertyName,
      })),
    })),
  };
}

export function toAdminBilling(d: ApiAdminBilling): AdminBilling {
  return {
    plans: d.plans,
    month: d.month,
    payments: d.payments.map((p) => ({
      id: p.id,
      propertyId: p.property.id,
      propertyName: p.property.name,
      month: p.billedMonth.slice(0, 7),
      description: p.description,
      amount: p.amount,
      status: p.status,
      paidAt: kstMinute(p.paidAt) ?? "",
    })),
    trialsEnding: d.trialsEnding.map((t) => ({
      propertyId: t.property.id,
      propertyName: t.property.name,
      planName: t.planName,
      endsAt: t.trialEndsAt.slice(0, 10),
    })),
  };
}

export function toAdminAnnouncements(list: ApiAdminAnnouncement[]): AdminAnnouncement[] {
  return list.map((a) => ({
    id: a.id,
    text: a.text,
    link: a.link,
    target: a.target,
    propertyCount: a.propertyCount,
    admin: a.admin,
    at: kstMinute(a.createdAt) ?? "",
  }));
}

export function toAdminAudit(d: ApiAdminAudit): AdminAudit {
  return {
    next: d.next,
    items: d.items.map((r) => ({
      id: r.id,
      action: r.action,
      summary: r.summary,
      targetType: r.targetType,
      targetId: r.targetId,
      admin: r.admin,
      at: kstMinute(r.createdAt) ?? "",
    })),
  };
}

export function toAdminOperatorRows(list: (ApiAdmin & { isActive: boolean })[]): AdminOperatorRow[] {
  return list.map((a) => ({
    id: a.id,
    name: a.name,
    loginId: a.loginId,
    role: a.role,
    active: a.isActive,
    lastLoginAt: kstMinute(a.lastLoginAt),
    otpEnabled: Boolean(a.otpEnabled),
  }));
}

export function toAdminSmsLog(d: ApiAdminSms): AdminSmsLog {
  return {
    today: d.today,
    days: d.days,
    items: d.items.map((m) => ({
      id: m.id,
      kind: m.kind,
      channel: m.channel,
      phoneTail: m.phoneTail,
      status: m.status,
      error: m.error,
      at: kstMinute(m.createdAt) ?? "",
    })),
  };
}

export function toAdminErrors(items: ApiErrorIssue[]): AdminErrorIssue[] {
  return items.map((e) => ({
    id: e.id,
    method: e.method,
    path: e.path,
    name: e.name,
    message: e.message,
    stack: e.stack,
    count: e.count,
    firstAt: kstMinute(e.firstAt) ?? "",
    lastAt: kstMinute(e.lastAt) ?? "",
    resolved: Boolean(e.resolvedAt),
  }));
}
