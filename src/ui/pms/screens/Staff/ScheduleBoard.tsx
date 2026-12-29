"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ScheduleActions, ScheduleCell, ScheduleKind, ScheduleMonthData, StaffRole } from "@/core";
import { cx, weekdayKo } from "@/shared";
import { Card, Icon, PmButton, TableWrap } from "../../components";
import { ScheduleCellDialog } from "./ScheduleCellDialog";
import { ScheduleKindsDialog } from "./ScheduleKindsDialog";
import "./schedule.css";

const ROLE: Record<StaffRole, string> = {
  manager: "매니저",
  front: "프런트",
  night: "야간",
  housekeeping: "하우스키핑",
};
const monthLabel = (m: string) => `${m.slice(0, 4)}년 ${Number(m.slice(5))}월`;
const shiftMonth = (m: string, n: number) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
/** "10:00~10:00" · 쉬는 날은 빈 글자 */
export const kindTime = (k: Pick<ScheduleKind, "startTime" | "endTime">) =>
  k.startTime && k.endTime ? `${k.startTime}~${k.endTime}` : "";

type Brush = { kind: "pick" } | { kind: "paint"; kindId: string } | { kind: "erase" };
type Key = `${string}|${string}`;
const keyOf = (staffId: string, date: string): Key => `${staffId}|${date}`;

/**
 * 한 달 근무표 — 엑셀처럼 날짜(줄) × 직원(칸).
 * 위의 근무 종류를 고르고 칸을 누르거나 끌면 칠해지고, '고르기'에서 칸을 누르면 근무 · 메모(동행 등)를 정한다.
 */
export function ScheduleBoard({
  data,
  today,
  actions,
  monthHref,
}: {
  data: ScheduleMonthData;
  today: string;
  actions?: ScheduleActions;
  monthHref: (month: string | null) => string;
}) {
  const router = useRouter();
  // 서버 값 위에 고친 칸만 덮어쓴다 — 새로 받아 오면 버린다
  const [base, setBase] = useState(data);
  const [edits, setEdits] = useState<Partial<Record<Key, ScheduleCell | null>>>({});
  if (base !== data) {
    setBase(data);
    setEdits({});
  }
  const [memo, setMemo] = useState(data.memo);
  const [memoBase, setMemoBase] = useState(data.memo);
  if (memoBase !== data.memo) {
    setMemoBase(data.memo);
    setMemo(data.memo);
  }
  const [brush, setBrush] = useState<Brush>({ kind: "pick" });
  const [open, setOpen] = useState<{ staffId: string; date: string } | null>(null);
  const [kindsOpen, setKindsOpen] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const kinds = data.kinds;
  const live = kinds.filter((k) => !k.archived);
  const kindById = useMemo(() => new Map(kinds.map((k) => [k.id, k])), [kinds]);
  const cellOf = (staffId: string, date: string): ScheduleCell | null => {
    const k = keyOf(staffId, date);
    if (k in edits) return edits[k] ?? null;
    return data.cells[staffId]?.[date] ?? null;
  };
  const usable = (m: ScheduleMonthData["members"][number], d: string) => d >= m.from && (!m.until || d <= m.until);
  const thisMonth = today.slice(0, 7) === data.month;

  /** 바꾼 칸 저장 — 실패하면 되돌린다 */
  const save = (changes: { staffId: string; date: string; cell: ScheduleCell | null; withNote: boolean }[]) => {
    if (changes.length === 0) return;
    const before = Object.fromEntries(changes.map((c) => [keyOf(c.staffId, c.date), cellOf(c.staffId, c.date)]));
    setEdits((e) => ({ ...e, ...Object.fromEntries(changes.map((c) => [keyOf(c.staffId, c.date), c.cell])) }));
    if (!actions) return setNote({ bad: false, text: "체험 모드라 저장되지 않아요. 실제 서비스에서는 바로 반영돼요." });
    start(async () => {
      const r = await actions.setCells(
        changes.map((c) => ({
          staffId: c.staffId,
          date: c.date,
          kindId: c.cell?.kindId ?? null,
          ...(c.withNote ? { note: c.cell?.note ?? null } : {}),
        })),
      );
      if (!r.ok) {
        setEdits((e) => ({ ...e, ...before }));
        return setNote({ bad: true, text: r.message });
      }
      setNote(null);
    });
  };

  // ── 칠하기 (누르고 끌기) ──
  const painting = useRef<Map<Key, { staffId: string; date: string }> | null>(null);
  const [painted, setPainted] = useState<ReadonlySet<Key>>(new Set());
  const paintValue = (): ScheduleCell | null => (brush.kind === "paint" ? { kindId: brush.kindId, note: null } : null);
  const addPaint = (staffId: string, date: string) => {
    const map = painting.current;
    if (!map) return;
    const k = keyOf(staffId, date);
    if (map.has(k)) return;
    map.set(k, { staffId, date });
    setPainted(new Set(map.keys()));
  };
  const finishPaint = () => {
    const map = painting.current;
    painting.current = null;
    setPainted(new Set());
    if (!map) return;
    const value = paintValue();
    save(
      [...map.values()]
        .filter((c) => (cellOf(c.staffId, c.date)?.kindId ?? null) !== (value?.kindId ?? null))
        .map((c) => ({
          ...c,
          // 칠할 때는 메모를 지우지 않는다 (같은 칸을 다른 근무로 바꿀 때만 메모가 남는다)
          cell: value ? { kindId: value.kindId, note: cellOf(c.staffId, c.date)?.note ?? null } : null,
          withNote: false,
        })),
    );
  };
  const finishRef = useRef(finishPaint);
  useEffect(() => {
    finishRef.current = finishPaint;
  });
  useEffect(() => {
    const up = () => finishRef.current();
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const onCellDown = (e: React.PointerEvent, staffId: string, date: string) => {
    if (brush.kind === "pick") return;
    e.preventDefault();
    // 손가락으로 끌어도 다른 칸이 잡히게
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    painting.current = new Map();
    addPaint(staffId, date);
  };
  const onCellEnter = (staffId: string, date: string) => {
    if (painting.current) addPaint(staffId, date);
  };
  const onCellClick = (staffId: string, date: string) => {
    if (brush.kind === "pick") setOpen({ staffId, date });
  };
  // 키보드로 칠하기 (Enter · Space)
  const onCellKey = (e: React.KeyboardEvent, staffId: string, date: string) => {
    if (brush.kind === "pick" || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    const value = paintValue();
    save([
      {
        staffId,
        date,
        cell: value ? { kindId: value.kindId, note: cellOf(staffId, date)?.note ?? null } : null,
        withNote: false,
      },
    ]);
  };

  // ── 날마다 근무 인원 · 사람마다 근무 일수 ──
  const working = (c: ScheduleCell | null) => {
    const k = c?.kindId ? kindById.get(c.kindId) : undefined;
    return !!k && k.category !== "off";
  };
  const dayCount = (d: string) => data.members.filter((m) => working(cellOf(m.id, d))).length;
  const unsetDays = (d: string) => data.members.filter((m) => usable(m, d) && !cellOf(m.id, d)).length;
  const personDays = (id: string) => data.dates.filter((d) => working(cellOf(id, d))).length;
  const personHours = (id: string) =>
    data.dates.reduce((s, d) => {
      const c = cellOf(id, d);
      const k = c?.kindId ? kindById.get(c.kindId) : undefined;
      return s + (k && k.category !== "off" ? (k.hours ?? 0) : 0);
    }, 0);
  const gaps = data.dates.filter((d) => dayCount(d) === 0 && data.members.some((m) => usable(m, d))).length;

  const saveMemo = () =>
    start(async () => {
      if (!actions) return setNote({ bad: false, text: "체험 모드라 저장되지 않아요." });
      const r = await actions.setMemo(data.month, memo);
      setNote(r.ok ? { bad: false, text: "특이사항을 저장했어요." } : { bad: true, text: r.message });
    });

  const openMember = open ? data.members.find((m) => m.id === open.staffId) : undefined;

  return (
    <Card
      title="근무표"
      meta={
        <span className="sb-month">
          <Link
            className="sb-month__nav"
            aria-label="지난달"
            href={monthHref(shiftMonth(data.month, -1))}
            scroll={false}
          >
            <Icon name="chevronLeft" size={16} />
          </Link>
          <span className="num">{monthLabel(data.month)}</span>
          <Link
            className="sb-month__nav"
            aria-label="다음 달"
            href={monthHref(shiftMonth(data.month, 1))}
            scroll={false}
          >
            <Icon name="chevron" size={16} />
          </Link>
          {!thisMonth && (
            <Link className="sb-month__today" href={monthHref(null)} scroll={false}>
              이번 달로
            </Link>
          )}
        </span>
      }
      flush
    >
      <div className="sb-tools">
        <div className="sb-brush" role="radiogroup" aria-label="칸을 누르면">
          <button
            type="button"
            role="radio"
            aria-checked={brush.kind === "pick"}
            className={cx("sb-chip sb-chip--tool", brush.kind === "pick" && "is-on")}
            onClick={() => setBrush({ kind: "pick" })}
          >
            <Icon name="edit" size={14} /> 칸 고르기
          </button>
          {live.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={brush.kind === "paint" && brush.kindId === k.id}
              className={cx("sb-chip", `sk-${k.color}`, brush.kind === "paint" && brush.kindId === k.id && "is-on")}
              onClick={() => setBrush({ kind: "paint", kindId: k.id })}
            >
              <span className="sb-chip__dot" aria-hidden="true" />
              {k.name}
              {kindTime(k) && <small className="num">{kindTime(k)}</small>}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={brush.kind === "erase"}
            className={cx("sb-chip sb-chip--tool", brush.kind === "erase" && "is-on")}
            onClick={() => setBrush({ kind: "erase" })}
          >
            <Icon name="undo" size={14} /> 비우기
          </button>
        </div>
        <PmButton size="sm" variant="ghost" icon="settings" onClick={() => setKindsOpen(true)}>
          근무 종류
        </PmButton>
      </div>
      <p className="sb-hint">
        {brush.kind === "pick"
          ? "칸을 누르면 근무와 메모(동행하는 사람 등)를 정해요. 위에서 근무를 고르면 칸을 누르거나 끌어서 한 번에 칠해요."
          : brush.kind === "erase"
            ? "칸을 누르거나 끌면 비워요(미정)."
            : `칸을 누르거나 끌면 '${kindById.get(brush.kindId)?.name ?? ""}'(으)로 칠해요. 바꾼 칸은 바로 저장돼요.`}
      </p>

      {data.members.length === 0 ? (
        <p className="sb-empty">직원을 등록하면 근무표를 짤 수 있어요.</p>
      ) : (
        <TableWrap>
          <table className={cx("sb-table", brush.kind !== "pick" && "is-painting")} aria-busy={pending || undefined}>
            <thead>
              <tr>
                <th scope="col" className="sb-date">
                  날짜
                </th>
                {data.members.map((m) => (
                  <th key={m.id} scope="col" className="sb-person">
                    <strong>{m.name}</strong>
                    <small>{ROLE[m.role]}</small>
                  </th>
                ))}
                <th scope="col" className="sb-count">
                  근무
                </th>
              </tr>
            </thead>
            <tbody>
              {data.dates.map((d) => {
                const wd = weekdayKo(d);
                const n = dayCount(d);
                const gap = n === 0 && data.members.some((m) => usable(m, d));
                return (
                  <tr
                    key={d}
                    className={cx(wd === "토" && "is-sat", wd === "일" && "is-sun", d === today && "is-today")}
                  >
                    <th scope="row" className="sb-date">
                      <span className="num">{Number(d.slice(8))}</span> <small>{wd}</small>
                    </th>
                    {data.members.map((m) => {
                      if (!usable(m, d))
                        return (
                          <td key={m.id} className="sb-cell is-out">
                            <span className="pm-sr">{d < m.from ? "입사 전" : "퇴사 후"}</span>
                          </td>
                        );
                      const c = cellOf(m.id, d);
                      const k = c?.kindId ? kindById.get(c.kindId) : undefined;
                      const hot = painted.has(keyOf(m.id, d));
                      const label = `${m.name} ${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 ${k ? k.name : "미정"}${c?.note ? `, ${c.note}` : ""}`;
                      return (
                        <td key={m.id} className="sb-cell">
                          <button
                            type="button"
                            className={cx("sb-slot", k && `sk-${k.color}`, k && "has-kind", hot && "is-hot")}
                            aria-label={label}
                            onPointerDown={(e) => onCellDown(e, m.id, d)}
                            onPointerEnter={() => onCellEnter(m.id, d)}
                            onClick={() => onCellClick(m.id, d)}
                            onKeyDown={(e) => onCellKey(e, m.id, d)}
                          >
                            {k ? (
                              <span className="sb-slot__k">{k.short}</span>
                            ) : (
                              <span className="sb-slot__none">·</span>
                            )}
                            {c?.note && <span className="sb-slot__note">{c.note}</span>}
                          </button>
                        </td>
                      );
                    })}
                    <td className={cx("sb-count num", gap && "is-gap")}>
                      {gap ? (
                        <span className="sb-gap">
                          <Icon name="alert" size={13} /> 없음
                        </span>
                      ) : (
                        <>
                          {n}명{unsetDays(d) > 0 && <small> (미정 {unsetDays(d)})</small>}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="sb-date">
                  합계
                </th>
                {data.members.map((m) => (
                  <td key={m.id} className="sb-total num">
                    {personDays(m.id)}일
                    <small>{personHours(m.id) > 0 ? `${Math.round(personHours(m.id))}시간` : ""}</small>
                  </td>
                ))}
                <td className={cx("sb-count", gaps > 0 && "is-gap")}>{gaps > 0 ? `빈 날 ${gaps}` : ""}</td>
              </tr>
            </tfoot>
          </table>
        </TableWrap>
      )}

      {note && (
        <p className={cx("sb-note", note.bad && "is-bad")} role={note.bad ? "alert" : "status"}>
          {note.text}
        </p>
      )}

      <div className="sb-memo">
        <label htmlFor="sb-memo">특이사항</label>
        <textarea
          id="sb-memo"
          className="pm-input"
          rows={3}
          maxLength={2000}
          placeholder="예: 9일 소방 점검 — 오전 근무자 대기, 교육 끝나면 각자 업장으로 복귀"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
        />
        <PmButton size="sm" variant="ghost" disabled={pending || memo === data.memo} onClick={saveMemo}>
          저장
        </PmButton>
      </div>

      {open && openMember && (
        <ScheduleCellDialog
          name={openMember.name}
          date={open.date}
          kinds={live}
          value={cellOf(open.staffId, open.date)}
          archivedKind={(() => {
            const id = cellOf(open.staffId, open.date)?.kindId;
            const k = id ? kindById.get(id) : undefined;
            return k?.archived ? k : undefined;
          })()}
          onClose={() => setOpen(null)}
          onSave={(cell) => {
            save([{ staffId: open.staffId, date: open.date, cell, withNote: true }]);
            setOpen(null);
          }}
        />
      )}
      {kindsOpen && (
        <ScheduleKindsDialog
          kinds={live}
          actions={actions}
          onClose={() => setKindsOpen(false)}
          onChanged={() => router.refresh()}
        />
      )}
    </Card>
  );
}
