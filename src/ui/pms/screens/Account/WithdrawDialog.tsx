"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AccountActions } from "@/core";
import { Modal } from "../../components";
import { AxButton, AxTextField } from "../../components/Astryx";
import "./account.css";

/**
 * 회원 탈퇴 확인 — '탈퇴' 를 직접 쓰고, 비밀번호가 있는 계정은 비밀번호도.
 * 성공하면 소개 화면으로 (로그인 쿠키는 서버 동작이 지운다).
 */
export function WithdrawDialog({
  hasPassword,
  withdraw,
  onClose,
}: {
  hasPassword: boolean;
  withdraw?: AccountActions["withdraw"];
  onClose: () => void;
}) {
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const ready = confirm.trim() === "탈퇴" && (!hasPassword || password.length > 0);

  const submit = () =>
    start(async () => {
      if (!withdraw) return setError("체험 모드라 탈퇴되지 않아요.");
      const r = await withdraw({ confirm: confirm.trim(), password: hasPassword ? password : undefined });
      if (!r.ok) return setError(r.message);
      router.replace("/");
      router.refresh();
    });

  return (
    <Modal
      title="우주스테이를 탈퇴할까요?"
      desc="탈퇴하면 되돌릴 수 없어요."
      onClose={onClose}
      footer={
        <>
          <AxButton variant="ghost" onClick={onClose} disabled={pending}>
            그만두기
          </AxButton>
          <AxButton variant="alert" onClick={submit} disabled={!ready || pending}>
            {pending ? "탈퇴하는 중…" : "탈퇴하기"}
          </AxButton>
        </>
      }
    >
      <ul className="ac-bye">
        <li>휴대폰 번호, 이름, 이메일, 소셜 로그인 연결, 알림 설정이 바로 지워져요.</li>
        <li>같은 계정으로 쓰던 우주밸리에도 더 이상 로그인할 수 없어요.</li>
        <li>
          업장 기록(매출, 직원 명부, 리뷰, 결제 기록)은 업장 것이라 남아요. 혼자 사장님인 업장이 있으면 먼저 정리해야
          해요.
        </li>
        <li>법에 따라 결제 기록은 5년, 접속 기록은 3개월 보관한 뒤 지워요.</li>
      </ul>
      <div className="ac-bye__fields">
        <AxTextField
          label="확인을 위해 '탈퇴'를 입력해 주세요"
          value={confirm}
          onChange={setConfirm}
          autoComplete="off"
        />
        {hasPassword && (
          <AxTextField
            label="비밀번호"
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
        )}
      </div>
      {error && (
        <p className="ac-bye__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
