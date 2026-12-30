import { Suspense } from "react";
import type { Metadata } from "next";
import { toAdminAnnouncements } from "@/infrastructure";
import { AdminNoticesScreen } from "@/ui/pms";
import { sendAnnouncementAction } from "../../_lib/actions";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "공지 보내기" };

export default function NoticesPage() {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Notices />
    </Suspense>
  );
}

async function Notices() {
  const r = await adminLoad((api) => Promise.all([api.adminProperties(), api.adminAnnouncements()]));
  if (!r) demoOnly();
  const [properties, history] = r;
  return (
    <AdminNoticesScreen
      properties={properties.map((p) => ({
        id: p.id,
        name: p.name,
        owner: p.ownerName,
        pilotGroup: p.pilot?.group ?? null,
      }))}
      history={toAdminAnnouncements(history)}
      actions={{ send: sendAnnouncementAction }}
    />
  );
}
