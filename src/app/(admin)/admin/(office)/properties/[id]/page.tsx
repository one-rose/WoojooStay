import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApiError, pmsRepository, toAdminOperators, toAdminPropertyDetail } from "@/infrastructure";
import { AdminPropertyPage } from "@/ui/pms";
import {
  addSupportNoteAction,
  adminOperatorsAction,
  adminPropertyAction,
  assignAdminManagerAction,
  loadPilotAction,
  removeSupportNoteAction,
  savePilotSurveyAction,
  setPilotAction,
} from "../../../_lib/actions";
import { adminLoad, demoOnly } from "../../../_lib/load";

export const metadata: Metadata = { title: "업장 상세" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const r = await adminLoad(async (api) => {
    try {
      return await Promise.all([api.adminProperty(id), api.adminList(), api.adminUsage(id)]);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return "missing" as const;
      throw e;
    }
  });
  if (!r) demoOnly();
  if (r === "missing") notFound();
  const [detail, admins, usage] = r;
  const channels = await pmsRepository.getChannels();
  return (
    <AdminPropertyPage
      key={id}
      id={id}
      initial={toAdminPropertyDetail(detail)}
      initialOperators={toAdminOperators(admins)}
      usage={usage}
      channels={channels}
      actions={{
        propertyDetail: adminPropertyAction,
        assignManager: assignAdminManagerAction,
        operators: adminOperatorsAction,
      }}
      pilotActions={{
        setPilot: setPilotAction,
        saveSurvey: savePilotSurveyAction,
        addNote: addSupportNoteAction,
        removeNote: removeSupportNoteAction,
        loadPilot: loadPilotAction,
      }}
    />
  );
}
