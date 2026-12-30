"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AdminAnnouncement, AdminNoticeActions } from "@/core";
import { formatNumber } from "@/shared";
import { Card, PageHead } from "../../components";
import { AxButton } from "../../components/Astryx";
import "./admin-office.css";

const LINKS: { value: string; label: string }[] = [
  { value: "", label: "바로가기 없음" },
  { value: "/app", label: "오늘 현황" },
  { value: "/app/reviews", label: "리뷰" },
  { value: "/app/ledger", label: "매출장부" },
  { value: "/app/staff", label: "직원" },
  { value: "/app/settings", label: "설정" },
];
const MAX = 300;

/**
 * 공지 보내기 — 사장님 · 매니저 앱 알림으로. 전체 업장 또는 고른 업장.
 * 보내기 전에 받는 곳 수를 한 번 더 확인한다.
 */
export function AdminNoticesScreen({
  properties,
  history,
  actions,
}: {
  properties: readonly { id: string; name: string; owner?: string; pilotGroup?: string | null }[];
  history: readonly AdminAnnouncement[];
  actions: AdminNoticeActions;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [target, setTarget] = useState<"ALL" | "SELECTED">("SELECTED");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const groups = useMemo(
    () => [...new Set(properties.map((p) => p.pilotGroup).filter((g): g is string => !!g))],
    [properties],
  );
  const shown = useMemo(() => {
    const t = q.trim().replace(/\s+/g, "");
    return t ? properties.filter((p) => `${p.name}${p.owner ?? ""}`.replace(/\s+/g, "").includes(t)) : properties;
  }, [properties, q]);
  const count = target === "ALL" ? properties.length : picked.size;
  const ready = text.trim().length >= 2 && count > 0;

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const pickMany = (ids: string[], on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  const send = () =>
    start(async () => {
      const r = await actions.send({
        text: text.trim(),
        link: link || undefined,
        target,
        propertyIds: target === "SELECTED" ? [...picked] : undefined,
      });
      setConfirm(false);
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setNote({ bad: false, text: `업장 ${formatNumber(r.data.propertyCount)}곳에 공지를 보냈어요.` });
      setText("");
      setPicked(new Set());
      router.refresh();
    });

  return (
    <div className="ao">
      <PageHead
        title="공지 보내기"
        desc="사장님과 매니저의 앱 알림으로 가요. 점검, 새 기능, 요금 안내처럼 모두가 알아야 할 때만 보내 주세요."
      />
      {note && (
        <p className={note.bad ? "ad-note is-bad" : "ad-note"} role="status">
          {note.text}
        </p>
      )}
      <div className="ao-grid ao-grid--notice">
        <Card title="새 공지">
          <div className="ao-form">
            <label className="ao-field">
              <span>내용</span>
              <textarea
                className="pm-input"
                rows={4}
                value={text}
                maxLength={MAX}
                onChange={(e) => {
                  setText(e.target.value);
                  setConfirm(false);
                }}
                placeholder="예: 1월 2일 새벽 2시부터 30분 동안 점검해요. 그동안 리뷰 수집이 잠시 멈춰요."
              />
              <small className="ao-count num">
                {text.length}/{MAX}
              </small>
            </label>
            <label className="ao-field">
              <span>누르면 갈 화면</span>
              <select className="pm-input" value={link} onChange={(e) => setLink(e.target.value)}>
                {LINKS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="ao-field">
              <legend>받는 곳</legend>
              <div className="ao-seg" role="radiogroup">
                <label className={target === "SELECTED" ? "is-on" : ""}>
                  <input
                    type="radio"
                    name="target"
                    checked={target === "SELECTED"}
                    onChange={() => {
                      setTarget("SELECTED");
                      setConfirm(false);
                    }}
                  />
                  고른 업장
                </label>
                <label className={target === "ALL" ? "is-on" : ""}>
                  <input
                    type="radio"
                    name="target"
                    checked={target === "ALL"}
                    onChange={() => {
                      setTarget("ALL");
                      setConfirm(false);
                    }}
                  />
                  전체 업장 {formatNumber(properties.length)}곳
                </label>
              </div>
            </fieldset>

            <div className="ao-preview" aria-label="알림 미리보기">
              <span className="ao-preview__app">우주스테이</span>
              <p>[우주스테이 공지] {text.trim() || "공지 내용이 여기에 보여요."}</p>
            </div>

            {confirm ? (
              <div className="ao-confirm" role="alert">
                <p>
                  <strong className="num">업장 {formatNumber(count)}곳</strong>의 사장님과 매니저에게 바로 알림이 가요.
                  보낸 뒤에는 취소할 수 없어요.
                </p>
                <div className="ao-confirm__acts">
                  <AxButton variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
                    다시 볼게요
                  </AxButton>
                  <AxButton variant="navy" size="sm" disabled={pending} onClick={send}>
                    {pending ? "보내는 중…" : "보내기"}
                  </AxButton>
                </div>
              </div>
            ) : (
              <AxButton variant="navy" disabled={!ready} onClick={() => setConfirm(true)}>
                {count > 0 ? `업장 ${formatNumber(count)}곳에 보내기` : "받을 업장을 골라 주세요"}
              </AxButton>
            )}
          </div>
        </Card>

        <Card
          title={target === "ALL" ? "받는 업장" : "업장 고르기"}
          meta={target === "SELECTED" ? `${picked.size}곳 고름` : undefined}
        >
          {target === "ALL" ? (
            <p className="ao-empty">지금 있는 모든 업장 {formatNumber(properties.length)}곳에 보내요.</p>
          ) : (
            <>
              <div className="ao-pickbar">
                <input
                  className="pm-input"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="업장명, 사장님 이름"
                  aria-label="업장 찾기"
                />
                <button
                  type="button"
                  className="ao-chip"
                  onClick={() =>
                    pickMany(
                      shown.map((p) => p.id),
                      true,
                    )
                  }
                >
                  보이는 곳 모두
                </button>
                {picked.size > 0 && (
                  <button type="button" className="ao-chip" onClick={() => setPicked(new Set())}>
                    모두 빼기
                  </button>
                )}
                {groups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className="ao-chip"
                    onClick={() =>
                      pickMany(
                        properties.filter((p) => p.pilotGroup === g).map((p) => p.id),
                        true,
                      )
                    }
                  >
                    실증 {g}
                  </button>
                ))}
              </div>
              <ul className="ao-picks">
                {shown.length === 0 && <li className="is-muted">찾는 업장이 없어요.</li>}
                {shown.map((p) => (
                  <li key={p.id}>
                    <label>
                      <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                      <span>
                        <strong>{p.name}</strong>
                        {p.owner && <small>{p.owner}</small>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>

      <h2 className="ao-h2">보낸 공지</h2>
      <Card flush>
        {history.length === 0 ? (
          <p className="ao-empty ao-pad">아직 보낸 공지가 없어요.</p>
        ) : (
          <ul className="ao-hist">
            {history.map((a) => (
              <li key={a.id}>
                <p>{a.text}</p>
                <span className="ao-hist__meta">
                  <span className="num">{a.at.replaceAll("-", ".")}</span>
                  <span>
                    {a.target === "ALL" ? "전체 " : ""}업장 {formatNumber(a.propertyCount)}곳
                  </span>
                  <span>{a.admin ?? "삭제된 운영자"}</span>
                  {a.link && <span>{LINKS.find((l) => l.value === a.link)?.label ?? a.link}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
