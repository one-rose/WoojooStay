"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type {
  AdminActions,
  AdminAttention,
  AdminSyncIssue,
  ChannelConnection,
  ChannelId,
  Inquiry,
  PropertyType,
} from "@/core";
import { Badge, Card, ChannelChip, PageHead, TableWrap, Tabs, type BadgeTone } from "../../components";
import { AxButton } from "../../components/Astryx";
import { AdminAttentionTab } from "./AdminAttentionTab";
import "./admin-office.css";

export type SupportTab = "attention" | "sync" | "inquiries";
const TYPE: Record<PropertyType, string> = {
  hotel: "호텔",
  motel: "모텔",
  pension: "펜션",
  guesthouse: "게스트하우스",
};
const STATUS: Record<Inquiry["status"], { tone: BadgeTone; label: string }> = {
  new: { tone: "warn", label: "접수" },
  contacted: { tone: "info", label: "연락함" },
  done: { tone: "ok", label: "완료" },
};
const NEXT: Record<Inquiry["status"], Inquiry["status"]> = { new: "contacted", contacted: "done", done: "done" };

/**
 * 고객 지원 — 연락할 곳 · 수집이 멈춘 채널 · 도입 문의를 한 화면에서.
 * 업장 이름을 누르면 업장 상세로.
 */
export function AdminSupportScreen({
  attention,
  syncIssues,
  inquiries,
  channels,
  actions,
  tab: initial = "attention",
}: {
  attention: AdminAttention;
  syncIssues: readonly AdminSyncIssue[];
  inquiries: readonly Inquiry[];
  channels: readonly ChannelConnection[];
  actions: AdminActions;
  tab?: SupportTab;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<SupportTab>(initial);
  const [issues, setIssues] = useState(syncIssues);
  const [inq, setInq] = useState(inquiries);
  const [inqFilter, setInqFilter] = useState<"open" | "all">("open");
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const names = Object.fromEntries(channels.map((c) => [c.channel, c.name])) as Record<ChannelId, string>;
  const fresh = inq.filter((q) => q.status === "new").length;
  const inqShown = inqFilter === "open" ? inq.filter((q) => q.status !== "done") : inq;

  const change = (t: SupportTab) => {
    setTab(t);
    setNote(null);
    router.replace(t === "attention" ? "/admin/support" : `/admin/support?tab=${t}`, { scroll: false });
  };

  const moveInquiry = (q: Inquiry) =>
    start(async () => {
      const next = NEXT[q.status];
      const r = await actions.setInquiryStatus(q.id, next);
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setInq((l) => l.map((x) => (x.id === q.id ? { ...x, status: next } : x)));
    });

  const notify = (id: string | undefined, property: string) =>
    start(async () => {
      if (!id) return;
      const r = await actions.notifySync(id);
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setNote({ bad: false, text: `${property} 사장님께 계정 재확인 알림을 보냈어요.` });
    });

  const retry = (id: string | undefined) =>
    start(async () => {
      if (!id) return;
      const r = await actions.retrySync(id);
      if (!r.ok) return setNote({ bad: true, text: r.message });
      if (r.data.status === "CONNECTED") {
        setIssues((l) => l.filter((x) => x.id !== id));
        setNote({ bad: false, text: "다시 수집했어요. 연결이 정상으로 돌아왔어요." });
      } else setNote({ bad: true, text: r.data.message ?? "여전히 수집에 실패해요." });
    });

  return (
    <div className="ao">
      <PageHead title="고객 지원" desc="오늘 연락할 업장, 수집이 멈춘 채널, 도입 문의를 차례로 처리해요." />
      <Tabs
        items={[
          { id: "attention", label: "연락할 곳", count: attention.items.length },
          { id: "sync", label: "수집이 멈춘 채널", count: issues.length },
          { id: "inquiries", label: "도입 문의", count: fresh },
        ]}
        value={tab}
        onChange={change}
        label="고객 지원 보기"
      />
      {note && (
        <p className={note.bad ? "ad-note is-bad" : "ad-note"} role="status">
          {note.text}
        </p>
      )}

      {tab === "attention" && (
        <AdminAttentionTab data={attention} onOpen={(id) => router.push(`/admin/properties/${id}`)} />
      )}

      {tab === "sync" && (
        <Card flush>
          <TableWrap>
            <table className="pm-table">
              <thead>
                <tr>
                  <th>업장</th>
                  <th>채널</th>
                  <th>발생</th>
                  <th>원인</th>
                  <th>
                    <span className="pm-sr">동작</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {issues.length === 0 && (
                  <tr>
                    <td colSpan={5} className="is-muted">
                      수집이 멈춘 채널이 없어요.
                    </td>
                  </tr>
                )}
                {issues.map((s) => (
                  <tr key={s.id ?? s.property + s.channel}>
                    <td>
                      <strong>{s.property}</strong>
                    </td>
                    <td>
                      <ChannelChip channel={s.channel} name={names[s.channel]} />
                    </td>
                    <td className="num">{s.since}</td>
                    <td className="is-wrap">{s.reason}</td>
                    <td className="is-num">
                      <span className="ad-acts">
                        <AxButton size="sm" variant="quiet" disabled={pending} onClick={() => retry(s.id)}>
                          다시 수집
                        </AxButton>
                        <AxButton size="sm" disabled={pending} onClick={() => notify(s.id, s.property)}>
                          사장님께 알림
                        </AxButton>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>
      )}

      {tab === "inquiries" && (
        <>
          <div className="ao-chips" role="group" aria-label="문의 거르기">
            <button
              type="button"
              className={inqFilter === "open" ? "ao-chip is-on" : "ao-chip"}
              aria-pressed={inqFilter === "open"}
              onClick={() => setInqFilter("open")}
            >
              처리 중 <span className="num">{inq.filter((q) => q.status !== "done").length}</span>
            </button>
            <button
              type="button"
              className={inqFilter === "all" ? "ao-chip is-on" : "ao-chip"}
              aria-pressed={inqFilter === "all"}
              onClick={() => setInqFilter("all")}
            >
              전체 <span className="num">{inq.length}</span>
            </button>
          </div>
          <Card flush>
            <TableWrap>
              <table className="pm-table">
                <thead>
                  <tr>
                    <th>접수</th>
                    <th>구분</th>
                    <th>보낸 사람</th>
                    <th>업장 규모</th>
                    <th>문의 내용</th>
                    <th>상태</th>
                    <th>
                      <span className="pm-sr">동작</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {inqShown.length === 0 && (
                    <tr>
                      <td colSpan={7} className="is-muted">
                        처리할 문의가 없어요.
                      </td>
                    </tr>
                  )}
                  {inqShown.map((q) => (
                    <tr key={q.id}>
                      <td className="num">{q.at.slice(5).replace("-", ".")}</td>
                      <td>{q.kind}</td>
                      <td>
                        <strong>{q.name}</strong>
                        <small className="ad-sub">{q.property}</small>
                        {q.phone && <small className="ad-sub num">{q.phone}</small>}
                      </td>
                      <td>{q.rooms ? `${TYPE[q.type]} ${q.rooms}실` : "-"}</td>
                      <td className="is-wrap">{q.message}</td>
                      <td>
                        <Badge tone={STATUS[q.status].tone}>{STATUS[q.status].label}</Badge>
                      </td>
                      <td className="is-num">
                        {q.status !== "done" && (
                          <AxButton size="sm" variant="ghost" disabled={pending} onClick={() => moveInquiry(q)}>
                            {q.status === "new" ? "연락함으로" : "완료로"}
                          </AxButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <p className="ad-foot">
              홈페이지의 &lsquo;도입 문의하기&rsquo;로 접수되면 운영팀에 바로 알림이 가요. 24시간 안에 연락해 주세요.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
