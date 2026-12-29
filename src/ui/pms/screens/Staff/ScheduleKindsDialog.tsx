"use client";

import { useState, useTransition } from "react";
import {
  SCHEDULE_COLORS,
  type ScheduleActions,
  type ScheduleCategory,
  type ScheduleColor,
  type ScheduleKind,
  type ScheduleKindInput,
} from "@/core";
import { cx } from "@/shared";
import { Field, Modal, PmButton } from "../../components";
import { kindTime } from "./ScheduleBoard";

const CATEGORY: Record<ScheduleCategory, string> = { work: "근무", training: "교육", off: "쉬는 날" };
const COLOR_NAME: Record<ScheduleColor, string> = {
  navy: "남색",
  blue: "파랑",
  teal: "청록",
  green: "초록",
  amber: "노랑",
  orange: "주황",
  rose: "분홍",
  violet: "보라",
  gray: "회색",
};

/** 자주 쓰는 근무 — 눌러서 바로 채운다 (호텔 현장 근무표에서 많이 쓰는 것) */
const TEMPLATES: readonly ScheduleKindInput[] = [
  { name: "24시간", short: "24시", color: "navy", category: "work", startTime: "10:00", endTime: "10:00" },
  { name: "주간", short: "주간", color: "blue", category: "work", startTime: "10:00", endTime: "19:00" },
  { name: "야간", short: "야간", color: "violet", category: "work", startTime: "19:00", endTime: "10:00" },
  { name: "교육(주간)", short: "교육", color: "amber", category: "training", startTime: "10:00", endTime: "19:00" },
  { name: "교육(24시)", short: "교24", color: "orange", category: "training", startTime: "10:00", endTime: "10:00" },
  { name: "휴무", short: "휴무", color: "gray", category: "off", startTime: null, endTime: null },
];

const EMPTY: ScheduleKindInput = {
  name: "",
  short: "",
  color: "teal",
  category: "work",
  startTime: "10:00",
  endTime: "19:00",
};

/** 근무 종류 관리 — 업장마다 이름 · 표 글자 · 색 · 시간 */
export function ScheduleKindsDialog({
  kinds,
  actions,
  onClose,
  onChanged,
}: {
  kinds: readonly ScheduleKind[];
  actions?: ScheduleActions;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<{ id: string | null; f: ScheduleKindInput } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const names = new Set(kinds.map((k) => k.name));

  const save = () =>
    editing &&
    start(async () => {
      setError(null);
      if (!actions) return setError("체험 모드라 저장되지 않아요.");
      const f = editing.f;
      const r = await actions.saveKind(editing.id, {
        ...f,
        name: f.name.trim(),
        short: f.short.trim() || f.name.trim().slice(0, 2),
        startTime: f.category === "off" ? null : f.startTime,
        endTime: f.category === "off" ? null : f.endTime,
      });
      if (!r.ok) return setError(r.message);
      setNotice(`'${r.data.name}'을(를) ${editing.id ? "고쳤어요" : "만들었어요"}.`);
      setEditing(null);
      onChanged();
    });
  const remove = (k: ScheduleKind) =>
    start(async () => {
      setError(null);
      if (!actions) return setError("체험 모드라 저장되지 않아요.");
      const r = await actions.removeKind(k.id);
      if (!r.ok) return setError(r.message);
      setNotice(
        r.data.archived
          ? `'${k.name}'을(를) 목록에서 뺐어요. 이미 짠 칸은 그대로 남아요.`
          : `'${k.name}'을(를) 지웠어요.`,
      );
      onChanged();
    });
  const set = <K extends keyof ScheduleKindInput>(key: K, v: ScheduleKindInput[K]) =>
    setEditing((e) => (e ? { ...e, f: { ...e.f, [key]: v } } : e));

  if (editing) {
    const f = editing.f;
    const ok = f.name.trim() && (f.category === "off" || (f.startTime && f.endTime));
    return (
      <Modal
        title={editing.id ? "근무 종류 고치기" : "근무 종류 만들기"}
        desc={editing.id ? "고치면 이미 짠 칸에도 바로 반영돼요." : undefined}
        onClose={() => setEditing(null)}
        footer={
          <>
            <PmButton variant="ghost" onClick={() => setEditing(null)}>
              뒤로
            </PmButton>
            <PmButton variant="primary" disabled={pending || !ok} onClick={save}>
              {pending ? "저장 중…" : "저장"}
            </PmButton>
          </>
        }
      >
        <form
          className="sb-kform"
          onSubmit={(e) => {
            e.preventDefault();
            if (ok) save();
          }}
        >
          <div className="sb-kform__two">
            <Field label="이름" required>
              <input
                className="pm-input"
                maxLength={20}
                placeholder="예: 24시간"
                value={f.name}
                onChange={(e) => set("name", e.target.value)}
              />
            </Field>
            <Field label="표에 보일 글자" hint="4자까지, 비우면 이름 앞 두 글자">
              <input
                className="pm-input"
                maxLength={4}
                placeholder="24시"
                value={f.short}
                onChange={(e) => set("short", e.target.value)}
              />
            </Field>
          </div>
          <Field label="구분" hint="교육은 근무 인원·근무 일수에 들어가요">
            <div className="pm-choice">
              {(Object.keys(CATEGORY) as ScheduleCategory[]).map((c) => (
                <label key={c}>
                  <input type="radio" name="sk-cat" checked={f.category === c} onChange={() => set("category", c)} />
                  {CATEGORY[c]}
                </label>
              ))}
            </div>
          </Field>
          {f.category !== "off" && (
            <div className="sb-kform__two">
              <Field label="시작" required>
                <input
                  className="pm-input"
                  type="time"
                  value={f.startTime ?? ""}
                  onChange={(e) => set("startTime", e.target.value || null)}
                />
              </Field>
              <Field label="끝" required hint="시작과 같으면 24시간, 이르면 다음 날까지">
                <input
                  className="pm-input"
                  type="time"
                  value={f.endTime ?? ""}
                  onChange={(e) => set("endTime", e.target.value || null)}
                />
              </Field>
            </div>
          )}
          <Field label="색">
            <div className="sb-colors" role="radiogroup" aria-label="색">
              {SCHEDULE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={f.color === c}
                  aria-label={COLOR_NAME[c]}
                  className={cx("sb-color", `sk-${c}`, f.color === c && "is-on")}
                  onClick={() => set("color", c)}
                />
              ))}
            </div>
          </Field>
          <div className="sb-kform__preview" aria-hidden="true">
            <span className={cx("sb-slot has-kind", `sk-${f.color}`)}>
              <span className="sb-slot__k">{f.short.trim() || f.name.trim().slice(0, 2) || "미리"}</span>
            </span>
            표에서 이렇게 보여요
          </div>
          {error && (
            <p className="pm-error" role="alert">
              {error}
            </p>
          )}
        </form>
      </Modal>
    );
  }

  const templates = TEMPLATES.filter((t) => !names.has(t.name));
  return (
    <Modal
      title="근무 종류"
      desc="업장에서 쓰는 근무를 정해요. 24시간 교대, 주간, 교육처럼 근무표 칸에 넣을 것들이에요."
      onClose={onClose}
      footer={
        <>
          <PmButton variant="ghost" onClick={onClose}>
            닫기
          </PmButton>
          <PmButton variant="primary" icon="plus" onClick={() => setEditing({ id: null, f: EMPTY })}>
            새로 만들기
          </PmButton>
        </>
      }
    >
      <ul className="sb-klist">
        {kinds.map((k) => (
          <li key={k.id}>
            <span className={cx("sb-slot has-kind", `sk-${k.color}`)} aria-hidden="true">
              <span className="sb-slot__k">{k.short}</span>
            </span>
            <span className="sb-klist__name">
              <strong>{k.name}</strong>
              <small>
                {CATEGORY[k.category]}
                {kindTime(k) && <span className="num">, {kindTime(k)}</span>}
                {k.hours != null && <span className="num"> ({k.hours}시간)</span>}
              </small>
            </span>
            <PmButton
              size="sm"
              variant="quiet"
              onClick={() =>
                setEditing({
                  id: k.id,
                  f: {
                    name: k.name,
                    short: k.short,
                    color: k.color,
                    category: k.category,
                    startTime: k.startTime,
                    endTime: k.endTime,
                  },
                })
              }
            >
              고치기
            </PmButton>
            <PmButton size="sm" variant="quiet" disabled={pending} onClick={() => remove(k)}>
              지우기
            </PmButton>
          </li>
        ))}
      </ul>
      {templates.length > 0 && (
        <div className="sb-templates">
          <p>자주 쓰는 근무 — 눌러서 시작해요</p>
          <div>
            {templates.map((t) => (
              <button
                key={t.name}
                type="button"
                className={cx("sb-chip", `sk-${t.color}`)}
                onClick={() => setEditing({ id: null, f: t })}
              >
                <span className="sb-chip__dot" aria-hidden="true" />
                {t.name}
                {kindTime(t) && <small className="num">{kindTime(t)}</small>}
              </button>
            ))}
          </div>
        </div>
      )}
      {notice && (
        <p className="sb-note" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="pm-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
