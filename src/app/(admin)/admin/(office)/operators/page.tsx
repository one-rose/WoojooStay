import { Suspense } from "react";
import type { Metadata } from "next";
import { toAdminOperatorRows } from "@/infrastructure";
import { AdminOperatorsScreen } from "@/ui/pms";
import {
  createOperatorAction,
  otpDisableAction,
  otpEnableAction,
  otpSetupAction,
  resetOperatorOtpAction,
  setOperatorActiveAction,
} from "../../_lib/actions";
import { adminLoad, demoOnly } from "../../_lib/load";

export const metadata: Metadata = { title: "운영자" };

export default function OperatorsPage() {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" />}>
      <Operators />
    </Suspense>
  );
}

async function Operators() {
  const r = await adminLoad((api) => Promise.all([api.adminMe(), api.adminList()]));
  if (!r) demoOnly();
  const [me, list] = r;
  return (
    <AdminOperatorsScreen
      rows={toAdminOperatorRows(list)}
      meId={me.id}
      isSuper={me.role === "SUPER"}
      actions={{ create: createOperatorAction, setActive: setOperatorActiveAction, resetOtp: resetOperatorOtpAction }}
      otp={{ setup: otpSetupAction, enable: otpEnableAction, disable: otpDisableAction }}
    />
  );
}
