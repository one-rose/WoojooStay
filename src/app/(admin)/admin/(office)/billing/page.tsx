import { Suspense } from "react";
import type { Metadata } from "next";
import { toAdminBilling } from "@/infrastructure";
import { AdminBillingScreen } from "@/ui/pms";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "구독·결제" };

const STATUS = ["PAID", "FAILED", "REFUNDED"] as const;
type Search = Promise<{ status?: string }>;

export default function BillingPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Billing searchParams={searchParams} />
    </Suspense>
  );
}

async function Billing({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const status = STATUS.find((s) => s === sp.status) ?? "";
  const r = await adminLoad((api) => api.adminBilling());
  if (!r) demoOnly();
  return <AdminBillingScreen data={toAdminBilling(r)} status={status} />;
}
