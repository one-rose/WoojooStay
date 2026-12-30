import { Suspense } from "react";
import type { Metadata } from "next";
import type { AdminUserFilter } from "@/core";
import { toAdminUsers } from "@/infrastructure";
import { AdminUsersScreen } from "@/ui/pms";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "회원" };

const FILTERS: readonly AdminUserFilter[] = ["owner", "staff", "dormant", "social"];
type Search = Promise<{ q?: string; filter?: string }>;

export default function UsersPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Users searchParams={searchParams} />
    </Suspense>
  );
}

async function Users({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const filter = FILTERS.find((f) => f === sp.filter) ?? "";
  const r = await adminLoad((api) => api.adminUsers(q || undefined, filter || undefined));
  if (!r) demoOnly();
  return <AdminUsersScreen data={toAdminUsers(r)} q={q} filter={filter} />;
}
