import { Suspense } from "react";
import type { Metadata } from "next";
import { toAdminData } from "@/infrastructure";
import { AdminPropertyTable } from "@/ui/pms";
import { PageHead } from "@/ui/pms/components";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "업장" };

export default function PropertiesPage() {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <List />
    </Suspense>
  );
}

async function List() {
  const r = await adminLoad((api) => Promise.all([api.adminMe(), api.adminOverview(), api.adminProperties()]));
  if (!r) demoOnly();
  const [me, overview, properties] = r;
  const data = toAdminData({ me, overview, properties, syncIssues: [], inquiries: [] });
  return (
    <div className="ao">
      <PageHead
        title="업장"
        desc="가입한 업장이에요. 이름을 누르면 사장님, 채널, 구독, 지원 메모를 한 화면에서 봐요."
      />
      <AdminPropertyTable rows={data.properties} hrefBase="/admin/properties/" />
    </div>
  );
}
