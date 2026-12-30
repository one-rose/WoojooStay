import { Suspense } from "react";
import { AdminShell } from "@/ui/pms";
import { adminLoad } from "../_lib/load";

/** 운영자 백오피스 틀 — 왼쪽 메뉴. 체험 모드면 메뉴 없이 대시보드 한 장 */
export default function OfficeLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Frame>{children}</Frame>
    </Suspense>
  );
}

async function Frame({ children }: { children: React.ReactNode }) {
  const r = await adminLoad((api) => Promise.all([api.adminMe(), api.adminOverview()]));
  if (!r) return <AdminShell>{children}</AdminShell>;
  const [me, ov] = r;
  return (
    <AdminShell
      me={{ name: me.name, loginId: me.loginId, role: me.role }}
      logoutPath="/admin/logout"
      support={ov.syncIssues + ov.newInquiries}
      errors={ov.serverErrors ?? 0}
    >
      {children}
    </AdminShell>
  );
}
