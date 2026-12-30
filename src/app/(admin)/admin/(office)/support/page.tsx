import { Suspense } from "react";
import type { Metadata } from "next";
import { pmsRepository, toAdminAttention, toAdminData } from "@/infrastructure";
import { AdminSupportScreen, type SupportTab } from "@/ui/pms";
import { notifySyncAction, retrySyncAction, setInquiryStatusAction } from "../../_lib/actions";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "고객 지원" };

const TABS: readonly SupportTab[] = ["attention", "sync", "inquiries"];
type Search = Promise<{ tab?: string }>;

export default function SupportPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Support searchParams={searchParams} />
    </Suspense>
  );
}

async function Support({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t === sp.tab) ?? "attention";
  const r = await adminLoad((api) =>
    Promise.all([
      api.adminMe(),
      api.adminOverview(),
      api.adminSyncIssues(),
      api.adminInquiries(),
      api.adminAttention(),
    ]),
  );
  if (!r) demoOnly();
  const [me, overview, syncIssues, inquiries, attention] = r;
  const data = toAdminData({ me, overview, properties: [], syncIssues, inquiries: inquiries.items });
  const channels = await pmsRepository.getChannels();
  return (
    <AdminSupportScreen
      tab={tab}
      attention={toAdminAttention(attention)}
      syncIssues={data.syncIssues}
      inquiries={data.inquiries}
      channels={channels}
      actions={{ retrySync: retrySyncAction, notifySync: notifySyncAction, setInquiryStatus: setInquiryStatusAction }}
    />
  );
}
