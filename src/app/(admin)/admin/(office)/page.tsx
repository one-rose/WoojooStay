import { Suspense } from "react";
import type { Metadata } from "next";
import { demoAdminAttention, demoAdminPilot, pmsRepository, toAdminDashboard } from "@/infrastructure";
import { AdminDashboardScreen, AdminScreen } from "@/ui/pms";
import { adminLoad } from "../_lib/load";

export const metadata: Metadata = { title: "대시보드" };

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const live = await adminLoad((api) => api.adminDashboard());
  if (live) return <AdminDashboardScreen data={toAdminDashboard(live)} />;
  // 체험 모드 — 예전 한 장짜리 화면을 예시 데이터로
  const channels = await pmsRepository.getChannels();
  const data = { ...(await pmsRepository.getAdmin()), pilot: demoAdminPilot(), attention: demoAdminAttention() };
  return <AdminScreen data={data} channels={channels} />;
}
