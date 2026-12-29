"use client";

import { useState } from "react";
import type { ScheduleCell, ScheduleKind } from "@/core";
import { cx, weekdayKo } from "@/shared";
import { Field, Modal, PmButton } from "../../components";
import { kindTime } from "./ScheduleBoard";

/** 근무표 한 칸 — 근무 종류 + 메모 (동행하는 신입 이름, '혼자 첫 근무' 같은 것) */
export function ScheduleCellDialog({
  name,
  date,
  kinds,
  value,
  archivedKind,
  onClose,
  onSave,
}: {
  name: string;
  date: string;
  kinds: readonly ScheduleKind[];
  value: ScheduleCell | null;
  /** 지운 근무 종류가 잡혀 있던 칸 — 그대로 둘 수 있게 보여 준다 */
  archivedKind?: ScheduleKind;
  onClose: () => void;
  onSave: (cell: ScheduleCell | null) => void;
}) {
  const [kindId, setKindId] = useState<string | null>(value?.kindId ?? null);
  const [note, setNote] = useState(value?.note ?? "");
  const options = archivedKind ? [...kinds, archivedKind] : kinds;
  const title = `${name}, ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${weekdayKo(date)})`;
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          {value && (
            <PmButton variant="quiet" onClick={() => onSave(null)}>
              비우기
            </PmButton>
          )}
          <PmButton variant="ghost" onClick={onClose}>
            취소
          </PmButton>
          <PmButton
            variant="primary"
            disabled={!kindId}
            onClick={() => kindId && onSave({ kindId, note: note.trim() || null })}
          >
            저장
          </PmButton>
        </>
      }
    >
      <div className="sb-pick">
        <Field label="근무">
          <div className="sb-pick__kinds" role="radiogroup" aria-label="근무">
            {options.map((k) => (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={kindId === k.id}
                className={cx("sb-kindbtn", `sk-${k.color}`, kindId === k.id && "is-on")}
                onClick={() => setKindId(k.id)}
              >
                <span className="sb-kindbtn__k">{k.short}</span>
                <span className="sb-kindbtn__name">
                  {k.name}
                  {k.archived && " (지운 종류)"}
                </span>
                {kindTime(k) && <small className="num">{kindTime(k)}</small>}
              </button>
            ))}
          </div>
        </Field>
        <Field label="메모" hint="동행하는 사람, '혼자 첫 근무' 같은 것 — 칸 아래에 작게 보여요">
          <input
            className="pm-input"
            maxLength={40}
            placeholder="예: 주현성 동행"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
