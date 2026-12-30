import { Suspense } from "react";
import type { Metadata } from "next";
import type { SmsKind, SmsStatus } from "@/core";
import { toAdminSmsLog } from "@/infrastructure";
import { AdminSmsScreen } from "@/ui/pms";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "문자 발송" };

const KINDS: readonly SmsKind[] = ["VERIFY", "INVITE", "CONTRACT", "PAYROLL", "ALERT"];
const STATUSES: readonly SmsStatus[] = ["SENT", "FAILED", "BLOCKED"];
type Search = Promise<{ days?: string; kind?: string; status?: string }>;

export default function SmsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Sms searchParams={searchParams} />
    </Suspense>
  );
}

async function Sms({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 7;
  const kind = KINDS.find((k) => k === sp.kind) ?? "";
  const status = STATUSES.find((s) => s === sp.status) ?? "";
  const r = await adminLoad((api) => api.adminSms({ days, kind: kind || undefined, status: status || undefined }));
  if (!r) demoOnly();
  return <AdminSmsScreen data={toAdminSmsLog(r)} days={days} kind={kind} status={status} />;
}
