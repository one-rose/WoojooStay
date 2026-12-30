import { Suspense } from "react";
import type { Metadata } from "next";
import { toAdminAudit, toAdminOperatorRows } from "@/infrastructure";
import { AdminAuditScreen } from "@/ui/pms";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "활동 기록" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Search = Promise<{ adminId?: string; before?: string }>;

export default function AuditPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Audit searchParams={searchParams} />
    </Suspense>
  );
}

async function Audit({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const adminId = sp.adminId && UUID.test(sp.adminId) ? sp.adminId : "";
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? sp.before : undefined;
  const r = await adminLoad((api) => Promise.all([api.adminAudit(adminId || undefined, before), api.adminList()]));
  if (!r) demoOnly();
  const [audit, list] = r;
  return <AdminAuditScreen data={toAdminAudit(audit)} operators={toAdminOperatorRows(list)} adminId={adminId} />;
}
