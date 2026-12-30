import { Suspense } from "react";
import type { Metadata } from "next";
import { toAdminPilotKpi } from "@/infrastructure";
import { AdminPilotTab } from "@/ui/pms";
import { PageHead } from "@/ui/pms/components";
import {
  addSupportNoteAction,
  loadPilotAction,
  removeSupportNoteAction,
  savePilotSurveyAction,
  setPilotAction,
} from "../../_lib/actions";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "실증 KPI" };

export default function PilotPage() {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Pilot />
    </Suspense>
  );
}

async function Pilot() {
  const r = await adminLoad((api) => api.adminPilot());
  if (!r) demoOnly();
  return (
    <div className="ao">
      <PageHead title="실증 KPI" desc="실증 업장 묶음의 주별 사용과 설문 값을 봐요. 업장 지정은 업장 상세에서 해요." />
      <AdminPilotTab
        kpi={toAdminPilotKpi(r)}
        actions={{
          setPilot: setPilotAction,
          saveSurvey: savePilotSurveyAction,
          addNote: addSupportNoteAction,
          removeNote: removeSupportNoteAction,
          loadPilot: loadPilotAction,
        }}
      />
    </div>
  );
}
