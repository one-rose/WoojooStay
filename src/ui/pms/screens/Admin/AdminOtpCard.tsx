"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AdminOtpActions } from "@/core";
import { qrSvgPath } from "@/shared";
import { Badge, Card } from "../../components";
import { AxButton, AxTextField } from "../../components/Astryx";
import "./admin-office.css";

/** 내 2단계 인증 — 인증 앱(구글 OTP 등)에 QR 을 등록하고, 앞으로 로그인할 때 6자리를 함께 넣는다 */
export function AdminOtpCard({ enabled, actions }: { enabled: boolean; actions: AdminOtpActions }) {
  const router = useRouter();
  const [setup, setSetup] = useState<{ secret: string; url: string } | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const qr = useMemo(() => (setup ? qrSvgPath(setup.url) : null), [setup]);

  const begin = () =>
    start(async () => {
      const r = await actions.setup();
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setNote(null);
      setSetup(r.data);
    });
  const enable = () =>
    start(async () => {
      const r = await actions.enable(code);
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setSetup(null);
      setCode("");
      setNote({ bad: false, text: "2단계 인증을 켰어요. 다음 로그인부터 6자리 코드를 함께 넣어 주세요." });
      router.refresh();
    });
  const disable = () =>
    start(async () => {
      const r = await actions.disable(password, code);
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setTurningOff(false);
      setCode("");
      setPassword("");
      setNote({ bad: false, text: "2단계 인증을 껐어요." });
      router.refresh();
    });

  return (
    <Card title="내 2단계 인증" action={enabled ? <Badge tone="ok">켜짐</Badge> : <Badge tone="warn">꺼짐</Badge>}>
      <p className="ao-hint ao-otp__lead">
        비밀번호가 새도 휴대폰이 없으면 들어올 수 없게 해요. 구글 OTP, 마이크로소프트 Authenticator 같은 인증 앱을 써요.
      </p>
      {note && (
        <p className={note.bad ? "ad-note is-bad" : "ad-note"} role="status">
          {note.text}
        </p>
      )}

      {!enabled && !setup && (
        <AxButton variant="navy" size="sm" disabled={pending} onClick={begin}>
          2단계 인증 켜기
        </AxButton>
      )}

      {!enabled && setup && qr && (
        <div className="ao-otp">
          <svg className="ao-otp__qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="인증 앱 등록 QR">
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
          <ol className="ao-otp__steps">
            <li>휴대폰 인증 앱에서 QR 을 찍어 주세요.</li>
            <li>
              찍을 수 없으면 이 키를 직접 넣어요
              <code className="ao-otp__key num">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
            </li>
            <li>앱에 보이는 6자리를 넣으면 켜져요.</li>
          </ol>
          <div className="ao-otp__form">
            <AxTextField
              label="인증 코드"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(v) => setCode(v.replace(/\D/g, ""))}
            />
            <AxButton variant="navy" size="sm" disabled={pending || code.length !== 6} onClick={enable}>
              켜기
            </AxButton>
          </div>
        </div>
      )}

      {enabled && !turningOff && (
        <AxButton variant="ghost" size="sm" onClick={() => setTurningOff(true)}>
          끄기
        </AxButton>
      )}
      {enabled && turningOff && (
        <div className="ao-otp__form">
          <AxTextField
            label="비밀번호"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
          <AxTextField
            label="인증 코드"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(v) => setCode(v.replace(/\D/g, ""))}
          />
          <AxButton variant="ghost" size="sm" disabled={pending} onClick={() => setTurningOff(false)}>
            취소
          </AxButton>
          <AxButton variant="navy" size="sm" disabled={pending || !password || code.length !== 6} onClick={disable}>
            끄기
          </AxButton>
        </div>
      )}
    </Card>
  );
}
