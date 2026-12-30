import { Suspense } from "react";
import type { Metadata } from "next";
import { toAdminErrors } from "@/infrastructure";
import { AdminErrorsScreen } from "@/ui/pms";
import { resolveErrorAction } from "../../_lib/actions";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "서버 오류" };

type Search = Promise<{ all?: string }>;

export default function ErrorsPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Errors searchParams={searchParams} />
    </Suspense>
  );
}

async function Errors({ searchParams }: { searchParams: Search }) {
  const all = (await searchParams).all === "true";
  const r = await adminLoad((api) => api.adminErrors(all));
  if (!r) demoOnly();
  return <AdminErrorsScreen items={toAdminErrors(r.items)} all={all} actions={{ resolve: resolveErrorAction }} />;
}
