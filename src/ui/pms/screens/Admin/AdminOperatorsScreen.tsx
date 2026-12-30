"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminOperatorActions, AdminOperatorRow, AdminOtpActions } from "@/core";
import { Badge, Card, PageHead, TableWrap } from "../../components";
import { AxButton, AxTextField } from "../../components/Astryx";
import { AdminOtpCard } from "./AdminOtpCard";
import "./admin-office.css";

/** 운영자 계정 — 최고 관리자만 추가 · 사용 중지할 수 있다 */
export function AdminOperatorsScreen({
  rows,
  meId,
  isSuper,
  actions,
  otp,
}: {
  rows: readonly AdminOperatorRow[];
  meId?: string;
  isSuper: boolean;
  actions: AdminOperatorActions;
  /** 내 2단계 인증 켜기·끄기 */
  otp?: AdminOtpActions;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [loginId, setLoginId] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"OPERATOR" | "SUPER">("OPERATOR");
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const create = () =>
    start(async () => {
      const r = await actions.create({ loginId: loginId.trim(), name: name.trim(), password, role });
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setNote({ bad: false, text: `${name.trim()}님 계정을 만들었어요. 비밀번호는 직접 전해 주세요.` });
      setAdding(false);
      setLoginId("");
      setName("");
      setPassword("");
      setRole("OPERATOR");
      router.refresh();
    });

  const toggle = (r: AdminOperatorRow) =>
    start(async () => {
      const res = await actions.setActive(r.id, !r.active);
      if (!res.ok) return setNote({ bad: true, text: res.message });
      setNote({
        bad: false,
        text: r.active ? `${r.name}님 계정을 사용 중지했어요.` : `${r.name}님 계정을 다시 쓸 수 있어요.`,
      });
      router.refresh();
    });

  const resetOtp = (r: AdminOperatorRow) =>
    start(async () => {
      const res = await actions.resetOtp(r.id);
      if (!res.ok) return setNote({ bad: true, text: res.message });
      setNote({ bad: false, text: `${r.name}님의 2단계 인증과 로그인 잠금을 풀었어요. 다시 켜 달라고 전해 주세요.` });
      router.refresh();
    });
  const me = rows.find((r) => r.id === meId);

  return (
    <div className="ao">
      <PageHead
        title="운영자"
        desc="백오피스에 들어오는 운영팀 계정이에요. 누가 무엇을 바꿨는지는 활동 기록에서 봐요."
        actions={
          isSuper && !adding ? (
            <AxButton variant="navy" size="sm" onClick={() => setAdding(true)}>
              운영자 추가
            </AxButton>
          ) : undefined
        }
      />
      {note && (
        <p className={note.bad ? "ad-note is-bad" : "ad-note"} role="status">
          {note.text}
        </p>
      )}
      {!isSuper && <p className="ao-hint">운영자 추가와 사용 중지는 최고 관리자만 할 수 있어요.</p>}
      {otp && me && <AdminOtpCard enabled={me.otpEnabled} actions={otp} />}

      {adding && (
        <Card title="운영자 추가">
          <div className="ao-opform">
            <AxTextField label="이름" value={name} onChange={setName} maxLength={30} autoComplete="off" />
            <AxTextField
              label="로그인 아이디"
              value={loginId}
              onChange={setLoginId}
              maxLength={60}
              hint="영문 소문자, 숫자, . _ - @ 로 3~60자"
              autoComplete="off"
            />
            <AxTextField
              label="처음 비밀번호"
              type="password"
              value={password}
              onChange={setPassword}
              hint="10자 이상, 영문·숫자·특수문자를 모두 넣어 주세요"
              autoComplete="new-password"
            />
            <label className="ao-field">
              <span>권한</span>
              <select
                className="pm-input"
                value={role}
                onChange={(e) => setRole(e.target.value as "OPERATOR" | "SUPER")}
              >
                <option value="OPERATOR">운영자</option>
                <option value="SUPER">최고 관리자</option>
              </select>
            </label>
          </div>
          <div className="ao-confirm__acts">
            <AxButton variant="ghost" size="sm" disabled={pending} onClick={() => setAdding(false)}>
              취소
            </AxButton>
            <AxButton
              variant="navy"
              size="sm"
              disabled={pending || !name.trim() || loginId.trim().length < 3 || password.length < 10}
              onClick={create}
            >
              {pending ? "만드는 중…" : "만들기"}
            </AxButton>
          </div>
        </Card>
      )}

      <Card flush>
        <TableWrap>
          <table className="pm-table">
            <thead>
              <tr>
                <th>이름</th>
                <th>로그인 아이디</th>
                <th>권한</th>
                <th>상태</th>
                <th>2단계 인증</th>
                <th>최근 접속</th>
                <th>
                  <span className="pm-sr">동작</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.name}</strong>
                    {r.id === meId && <small className="ad-sub">나</small>}
                  </td>
                  <td className="num">{r.loginId}</td>
                  <td>{r.role === "SUPER" ? "최고 관리자" : "운영자"}</td>
                  <td>{r.active ? <Badge tone="ok">사용 중</Badge> : <Badge tone="neutral">사용 중지</Badge>}</td>
                  <td>{r.otpEnabled ? <Badge tone="ok">켜짐</Badge> : <span className="is-muted">꺼짐</span>}</td>
                  <td className="num is-muted">{r.lastLoginAt?.replaceAll("-", ".") ?? "접속 없음"}</td>
                  <td className="is-num">
                    <span className="ad-acts">
                      <Link href={`/admin/audit?adminId=${r.id}`} className="ao-link">
                        활동 기록
                      </Link>
                      {isSuper && r.id !== meId && r.otpEnabled && (
                        <AxButton size="sm" variant="quiet" disabled={pending} onClick={() => resetOtp(r)}>
                          인증 풀기
                        </AxButton>
                      )}
                      {isSuper && r.id !== meId && (
                        <AxButton
                          size="sm"
                          variant={r.active ? "quiet" : "ghost"}
                          disabled={pending}
                          onClick={() => toggle(r)}
                        >
                          {r.active ? "사용 중지" : "다시 사용"}
                        </AxButton>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </div>
  );
}
