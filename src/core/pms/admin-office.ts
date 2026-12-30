/**
 * 운영자 백오피스 — 대시보드 · 회원 · 구독·결제 · 공지 · 활동 기록 · 운영자
 * 시각은 모두 한국 시간 "YYYY-MM-DD HH:mm" 문자열.
 */
import type { ActionResult } from "./pms";

export interface AdminDashboard {
  today: string;
  kpi: {
    properties: number;
    newProperties: number;
    users: number;
    newUsers: number;
    activeUsers7: number;
    paying: number;
    trial: number;
    pastDue: number;
    mrr: number;
  };
  /** 12주 — 월요일 날짜 기준 */
  trend: readonly { week: string; properties: number; users: number; paid: number }[];
  funnel: readonly { key: string; label: string; count: number }[];
  todo: {
    attention: number;
    syncIssues: number;
    newInquiries: number;
    failedPayments: number;
    trialsEnding: number;
    /** 해결 안 된 서버 오류 묶음 수 */
    serverErrors?: number;
    /** 오늘 문자가 전체 한도의 80%를 넘어 인증번호만 나가는 중 */
    smsNearLimit?: boolean;
  };
}

export type AdminLogin = "KAKAO" | "NAVER" | "GOOGLE" | "APPLE" | "PHONE";
export type AdminUserFilter = "owner" | "staff" | "dormant" | "social";

export interface AdminUserRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  joined: string;
  lastLoginAt: string | null;
  marketing: boolean;
  logins: readonly AdminLogin[];
  memberships: readonly { role: "owner" | "manager" | "staff"; propertyId: string; propertyName: string }[];
}

export interface AdminUsers {
  total: number;
  items: readonly AdminUserRow[];
}

export interface AdminBilling {
  plans: readonly {
    code: string;
    name: string;
    monthlyPrice: number;
    isAvailable: boolean;
    trial: number;
    active: number;
    pastDue: number;
    cancelled: number;
    mrr: number;
  }[];
  month: { paid: number; failed: number; refunded: number };
  payments: readonly {
    id: string;
    propertyId: string;
    propertyName: string;
    month: string;
    description: string;
    amount: number;
    status: "PAID" | "FAILED" | "REFUNDED";
    paidAt: string;
  }[];
  trialsEnding: readonly { propertyId: string; propertyName: string; planName: string; endsAt: string }[];
}

export interface AdminAnnouncement {
  id: string;
  text: string;
  link: string | null;
  target: "ALL" | "SELECTED";
  propertyCount: number;
  admin: string | null;
  at: string;
}

export interface AdminAnnouncementInput {
  text: string;
  link?: string;
  target: "ALL" | "SELECTED";
  propertyIds?: string[];
}

export interface AdminAuditRow {
  id: string;
  action: string;
  summary: string;
  targetType: string | null;
  targetId: string | null;
  admin: { name: string; loginId: string } | null;
  at: string;
}

export interface AdminAudit {
  items: readonly AdminAuditRow[];
  /** 다음 쪽 — 이 시각보다 앞선 기록 (ISO) */
  next: string | null;
}

export interface AdminUsage {
  days: number;
  kinds: readonly { kind: string; count: number }[];
}

export interface AdminOperatorRow {
  id: string;
  name: string;
  loginId: string;
  role: "SUPER" | "OPERATOR";
  active: boolean;
  lastLoginAt: string | null;
  /** 2단계 인증(인증 앱)을 켰는지 */
  otpEnabled: boolean;
}

export interface AdminOperatorInput {
  loginId: string;
  name: string;
  password: string;
  role: "SUPER" | "OPERATOR";
}

export interface AdminNoticeActions {
  send: (input: AdminAnnouncementInput) => Promise<ActionResult<{ propertyCount: number }>>;
}

export interface AdminOperatorActions {
  create: (input: AdminOperatorInput) => Promise<ActionResult>;
  setActive: (id: string, active: boolean) => Promise<ActionResult>;
  /** 휴대폰을 잃어버린 운영자의 2단계 인증·로그인 잠금 풀기 (최고 관리자) */
  resetOtp: (id: string) => Promise<ActionResult>;
}

/** 내 2단계 인증 (인증 앱 6자리) */
export interface AdminOtpActions {
  setup: () => Promise<ActionResult<{ secret: string; url: string }>>;
  enable: (code: string) => Promise<ActionResult>;
  disable: (password: string, code: string) => Promise<ActionResult>;
}

/* ─── 문자 발송 기록 · 서버 오류 ───────────────────────── */

export type SmsKind = "VERIFY" | "INVITE" | "CONTRACT" | "PAYROLL" | "ALERT";
export type SmsStatus = "SENT" | "FAILED" | "BLOCKED";

export interface AdminSmsLog {
  today: { sent: number; blocked: number; limit: number; reserveFrom: number };
  days: readonly { day: string; sent: number; failed: number; blocked: number }[];
  items: readonly {
    id: string;
    kind: SmsKind;
    /** SMS 문자 · ATA 알림톡 · LOG 개발용 */
    channel: "SMS" | "ATA" | "LOG";
    phoneTail: string;
    status: SmsStatus;
    error: string | null;
    /** "2026-12-31 09:12" (한국 시간) */
    at: string;
  }[];
}

export interface AdminErrorIssue {
  id: string;
  method: string;
  path: string;
  name: string;
  message: string;
  stack: string | null;
  count: number;
  firstAt: string;
  lastAt: string;
  resolved: boolean;
}

export interface AdminErrorActions {
  resolve: (id: string) => Promise<ActionResult>;
}
