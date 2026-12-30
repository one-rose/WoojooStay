"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AdminAuthActions } from "@/core";
import { Logo } from "@/ui/brand";
import { Icon } from "../../components";
import { AxButton, AxTextField } from "../../components/Astryx";
import "../Auth/auth.css";
import "../Auth/login.css";
import "./admin.css";

/** 운영자 로그인 (F0-14) — 사장님 앱과 다른 계정·다른 주소. actions 가 없으면 시안 */
export function AdminLoginScreen({ actions }: { actions?: AdminAuthActions }) {
  const router = useRouter();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  /** 2단계 인증을 켠 계정 — 비밀번호가 맞으면 코드 칸이 열린다 */
  const [needOtp, setNeedOtp] = useState(false);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actions) return router.push("/admin");
    start(async () => {
      setError(null);
      const r = await actions.login(loginId, password, needOtp ? otp : undefined);
      if (r.ok) return router.push(r.data.next);
      if (r.errorCode === "OTP_REQUIRED") {
        setNeedOtp(true);
        return setError(null);
      }
      setError(r.message);
    });
  };

  return (
    <div className="lg4">
      <header className="lg4-top">
        <Link href="/" aria-label="우주스테이 소개로">
          <Logo className="lg4-logo" />
        </Link>
      </header>
      <main className="lg4-main">
        <div>
          <form className="lg4-form" onSubmit={submit}>
            <header className="lg4-head">
              <h1 className="lg4-title">운영자 로그인</h1>
              <p className="lg4-desc">
                <Icon name="lock" size={15} /> 운영팀에서 발급한 계정만 들어올 수 있어요. 8시간이 지나면 자동으로
                로그아웃돼요.
              </p>
            </header>
            <AxTextField
              label="아이디"
              placeholder="아이디"
              autoComplete="username"
              value={loginId}
              onChange={setLoginId}
            />
            <AxTextField
              label="비밀번호"
              type="password"
              placeholder="비밀번호"
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
            />
            {needOtp && (
              <AxTextField
                label="인증 코드"
                placeholder="000000"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(v) => setOtp(v.replace(/\D/g, ""))}
                hint="휴대폰 인증 앱에 보이는 6자리 숫자예요."
                autoFocus
              />
            )}
            {error && <p className="pm-error">{error}</p>}
            <div className="lg4-cta">
              <AxButton variant="navy" type="submit" className="lg4-submit" loading={pending}>
                로그인하기
              </AxButton>
            </div>
            <p className="lg4-desc lg4-center">계정이 필요하면 최고 관리자에게 요청해 주세요.</p>
          </form>
        </div>
      </main>
    </div>
  );
}
