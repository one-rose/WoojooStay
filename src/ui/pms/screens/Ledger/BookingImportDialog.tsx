"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CHANNEL_OPTIONS, type BookingImportResult, type ChannelId, type LedgerActions } from "@/core";
import { formatWon } from "@/shared";
import { Field, Modal, PmButton } from "../../components";

const range = (r: BookingImportResult) =>
  r.from && r.to
    ? r.from === r.to
      ? r.from.replaceAll("-", ".")
      : `${r.from.replaceAll("-", ".")} ~ ${r.to.replaceAll("-", ".")}`
    : "-";

/**
 * 채널 예약 엑셀·CSV 올리기 — 채널 자동 연동이 열리기 전에 매출장부를 채운다.
 * 먼저 읽어서 보여 주고(저장 안 함), 사장님이 확인하면 올린다. 같은 예약번호는 덮어쓴다.
 */
export function BookingImportDialog({
  onImport,
  onClose,
  onDone,
}: {
  onImport: NonNullable<LedgerActions["importBookings"]>;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [channel, setChannel] = useState<ChannelId>("yanolja");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BookingImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (dry: boolean) =>
    start(async () => {
      if (!file) return;
      setError(null);
      const form = new FormData();
      form.append("channel", channel);
      form.append("dryRun", dry ? "1" : "0");
      form.append("file", file);
      const r = await onImport(form);
      if (!r.ok) {
        setPreview(null);
        return setError(r.message);
      }
      if (dry) return setPreview(r.data);
      onDone(`${r.data.channelName} 예약 ${r.data.created + r.data.updated}건을 장부에 넣었어요.`);
      router.refresh();
    });
  const reset = () => {
    setPreview(null);
    setError(null);
  };
  const total = preview ? preview.created + preview.updated : 0;

  return (
    <Modal
      title="예약 엑셀 올리기"
      desc="채널 파트너센터에서 내려받은 예약 목록(.xlsx, .csv)을 올리면 매출장부에 넣어요. 같은 예약을 다시 올려도 두 번 잡히지 않아요."
      onClose={onClose}
      footer={
        <>
          <PmButton variant="ghost" onClick={onClose}>
            취소
          </PmButton>
          {preview && total > 0 ? (
            <PmButton variant="primary" disabled={pending} onClick={() => send(false)}>
              {pending ? "넣는 중…" : `${total}건 장부에 넣기`}
            </PmButton>
          ) : (
            <PmButton variant="primary" disabled={pending || !file} onClick={() => send(true)}>
              {pending ? "읽는 중…" : "파일 읽기"}
            </PmButton>
          )}
        </>
      }
    >
      <div className="lg-import">
        <Field label="채널" required>
          <select
            className="pm-input"
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value as ChannelId);
              reset();
            }}
          >
            {CHANNEL_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="예약 목록 파일"
          required
          hint="예약번호, 입실일, 금액 칸이 있어야 해요. 취소된 예약은 매출에서 빠져요."
        >
          <input
            className="pm-input lg-import__file"
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              reset();
            }}
          />
        </Field>
        {preview && (
          <section className="lg-import__sum" aria-live="polite">
            <h3>{total > 0 ? "이렇게 읽었어요" : "넣을 예약이 없어요"}</h3>
            <dl>
              <div>
                <dt>새 예약</dt>
                <dd className="num">{preview.created}건</dd>
              </div>
              <div>
                <dt>바뀐 예약</dt>
                <dd className="num">{preview.updated}건</dd>
              </div>
              <div>
                <dt>취소·노쇼</dt>
                <dd className="num">{preview.cancelled}건</dd>
              </div>
              <div>
                <dt>예약매출</dt>
                <dd className="num">{formatWon(preview.sales)}</dd>
              </div>
              <div className="lg-import__wide">
                <dt>입실일</dt>
                <dd className="num">{range(preview)}</dd>
              </div>
            </dl>
            {preview.skippedCount > 0 && (
              <details className="lg-import__skip">
                <summary>읽지 못한 줄 {preview.skippedCount}개 — 넣지 않아요</summary>
                <ul>
                  {preview.skipped.map((s) => (
                    <li key={s.row}>
                      <span className="num">{s.row}번째 줄</span> {s.reason}
                    </li>
                  ))}
                  {preview.skippedCount > preview.skipped.length && <li>…</li>}
                </ul>
              </details>
            )}
          </section>
        )}
        {error && (
          <p className="pm-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
