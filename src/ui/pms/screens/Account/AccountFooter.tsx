"use client";

import { useState } from "react";
import Link from "next/link";
import type { AccountActions } from "@/core";
import { WithdrawDialog } from "./WithdrawDialog";
import "./account.css";

/** 직원 화면 맨 아래 — 약관 · 개인정보 처리방침 · 탈퇴 */
export function AccountFooter({
  hasPassword,
  withdraw,
}: {
  hasPassword: boolean;
  withdraw?: AccountActions["withdraw"];
}) {
  const [bye, setBye] = useState(false);
  return (
    <footer className="ac-foot">
      <Link href="/app/terms">이용약관</Link>
      <Link href="/app/privacy">개인정보 처리방침</Link>
      <button type="button" onClick={() => setBye(true)}>
        탈퇴하기
      </button>
      {bye && <WithdrawDialog hasPassword={hasPassword} withdraw={withdraw} onClose={() => setBye(false)} />}
    </footer>
  );
}
