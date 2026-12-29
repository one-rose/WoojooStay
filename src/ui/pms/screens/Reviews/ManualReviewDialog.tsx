"use client";

import { useState, useTransition } from "react";
import { CHANNEL_OPTIONS, type GuestReview, type ManualReviewInput, type ReviewActions } from "@/core";
import { cx } from "@/shared";
import { Field, Modal, PmButton } from "../../components";

const STARS = [5, 4, 3, 2, 1] as const;

/** 오늘 (한국 시간) YYYY-MM-DD */
const todayKst = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

/**
 * 리뷰 직접 올리기 — 채널 자동 연동 전, 파트너센터의 리뷰를 옮겨 붙이면 답글 초안을 만들어 준다.
 * 답글은 복사해서 파트너센터에 붙여넣는다.
 */
export function ManualReviewDialog({
  onAdd,
  onClose,
  onDone,
}: {
  onAdd: NonNullable<ReviewActions["addManual"]>;
  onClose: () => void;
  onDone: (review: GuestReview) => void;
}) {
  const [f, setF] = useState<ManualReviewInput>({
    channel: "yanolja",
    rating: 5,
    body: "",
    author: "",
    roomType: "",
    postedAt: todayKst(),
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ok = f.body.trim().length >= 2;
  const submit = () =>
    start(async () => {
      setError(null);
      const r = await onAdd({ ...f, body: f.body.trim() });
      if (!r.ok) return setError(r.message);
      onDone(r.data.review);
    });

  return (
    <Modal
      title="리뷰 직접 올리기"
      desc="파트너센터의 리뷰를 그대로 붙여 넣으면 답글 초안을 써 드려요. 답글은 복사해서 파트너센터에 붙여넣으면 돼요."
      onClose={onClose}
      footer={
        <>
          <PmButton variant="ghost" onClick={onClose}>
            취소
          </PmButton>
          <PmButton variant="primary" disabled={pending || !ok} onClick={submit}>
            {pending ? "초안 쓰는 중…" : "올리고 초안 받기"}
          </PmButton>
        </>
      }
    >
      <form
        className="rv-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) submit();
        }}
      >
        <div className="rv-add__two">
          <Field label="채널" required>
            <select
              className="pm-input"
              value={f.channel}
              onChange={(e) => setF((x) => ({ ...x, channel: e.target.value as ManualReviewInput["channel"] }))}
            >
              {CHANNEL_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="리뷰 쓴 날">
            <input
              className="pm-input"
              type="date"
              max={todayKst()}
              value={f.postedAt}
              onChange={(e) => setF((x) => ({ ...x, postedAt: e.target.value }))}
            />
          </Field>
        </div>
        <Field label="별점" required>
          <div className="rv-add__stars" role="radiogroup" aria-label="별점">
            {STARS.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={f.rating === n}
                className={cx("rv-add__star", f.rating === n && "is-on")}
                onClick={() => setF((x) => ({ ...x, rating: n }))}
              >
                {n}점
              </button>
            ))}
          </div>
        </Field>
        <Field label="리뷰 내용" required>
          <textarea
            className="pm-input rv-add__body"
            rows={6}
            maxLength={3000}
            placeholder="파트너센터에서 리뷰를 복사해 붙여 넣어 주세요."
            value={f.body}
            onChange={(e) => setF((x) => ({ ...x, body: e.target.value }))}
          />
        </Field>
        <div className="rv-add__two">
          <Field label="작성자" hint="비우면 '고객'으로 보여요">
            <input
              className="pm-input"
              maxLength={40}
              placeholder="김*수"
              value={f.author}
              onChange={(e) => setF((x) => ({ ...x, author: e.target.value }))}
            />
          </Field>
          <Field label="객실">
            <input
              className="pm-input"
              maxLength={80}
              placeholder="디럭스 더블"
              value={f.roomType}
              onChange={(e) => setF((x) => ({ ...x, roomType: e.target.value }))}
            />
          </Field>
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
