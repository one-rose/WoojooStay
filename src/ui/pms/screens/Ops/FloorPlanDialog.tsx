"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { ActionResult, FloorPlanReading, FloorPlanRoom, RoomInput } from "@/core";
import { cx } from "@/shared";
import { Icon, Modal, PmButton } from "../../components";

const MAX_PHOTOS = 5;
/** 올리기 전에 긴 변을 이만큼으로 줄인다 — 글씨는 남고 용량·AI 비용은 줄어든다 */
const MAX_SIDE = 2000;

/** 체험 모드 예시 — 지금 객실(2~7층) 위에 새로 올린 8~10층 평면도 3장 (public/demo). 906호는 글씨가 흐려 확인 필요 */
const SAMPLE_PHOTOS = ["8f", "9f", "10f"].map((f) => ({ url: `/demo/floor-plan-${f}.svg` }));
const sampleFloor = (floor: number, count: number) =>
  Array.from({ length: count }, (_, i) => {
    const number = `${floor}${String(i + 1).padStart(2, "0")}`;
    return { number, floor, roomType: null, unsure: number === "906" ? "글씨가 흐려요" : null, taken: false };
  });
const SAMPLE: FloorPlanReading = {
  engine: "openai",
  rooms: [...sampleFloor(8, 7), ...sampleFloor(9, 7), ...sampleFloor(10, 6)],
  skipped: ["10층 끝 창고"],
};

/** file 이 없으면 체험 모드 예시 평면도 */
type Photo = { file?: File; url: string };
/** 확인 결과 — keep: 등록, drop: 뺌, ask: 아직 확인 전 (흐린 호수) */
type Pick = { number: string; state: "keep" | "drop" | "ask" };

/** 사진을 JPG 로 줄인다. 브라우저가 못 여는 형식(HEIC 등)이면 null */
async function shrink(file: File): Promise<File | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.type === "image/jpeg" && file.size < 3_000_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.88));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : null;
  } catch {
    return null;
  }
}

/**
 * 평면도 사진으로 객실 등록 — 사진 올리기 → AI 가 층·호수 읽기 → 사장님 확인 → 등록.
 * 흐린 호수는 맞는지 묻고, 이미 있는 호수는 뺀다. read 가 없으면 체험 모드 예시를 보여 준다.
 */
export function FloorPlanDialog({
  read,
  sample,
  pending,
  onClose,
  onManual,
  onSubmit,
}: {
  read?: (form: FormData) => Promise<ActionResult<FloorPlanReading>>;
  /** 시연 서버면 예시 평면도를 미리 넣어 둔다 (시험 계정이 바로 눌러 보게) */
  sample?: () => Promise<ActionResult<FloorPlanReading & { photos: string[] }>>;
  pending: boolean;
  onClose: () => void;
  /** 직접 입력(층·호수 범위)으로 바꾸기 */
  onManual: () => void;
  onSubmit: (rooms: RoomInput[]) => void;
}) {
  // 체험 모드는 예시 평면도 3장을 미리 넣어 둔다 — 바로 "읽기"를 눌러 볼 수 있게
  const [photos, setPhotos] = useState<Photo[]>(read ? [] : SAMPLE_PHOTOS);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FloorPlanReading | null>(null);
  const [rooms, setRooms] = useState<FloorPlanRoom[]>([]);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [reading, startRead] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  /** 시연 서버 예시 결과 — 예시 사진만 있을 때 이걸 보여 준다 */
  const [demo, setDemo] = useState<FloorPlanReading | null>(null);

  useEffect(() => {
    if (!read || !sample) return;
    let alive = true;
    sample().then((r) => {
      if (!alive || !r.ok) return;
      const { photos: names, ...reading } = r.data;
      setDemo(reading);
      setPhotos((p) => (p.length ? p : names.map((f) => ({ url: `/demo/floor-plan-${f}.svg` }))));
    });
    return () => {
      alive = false;
    };
  }, [read, sample]);

  // 미리보기 주소는 다 쓰면 돌려준다
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = (list: FileList | null) => {
    if (!list) return;
    setError(null);
    // 내 사진을 고르면 예시 평면도는 뺀다 (시험 계정)
    const base = read ? photos.filter((p) => p.file) : photos;
    const room = MAX_PHOTOS - base.length;
    const next = [...list].filter((f) => f.type.startsWith("image/")).slice(0, room);
    if (list.length > room) setError(`사진은 ${MAX_PHOTOS}장까지 올릴 수 있어요.`);
    const made = next.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { file, url };
    });
    setPhotos([...base, ...made]);
  };

  const start = () =>
    startRead(async () => {
      setError(null);
      let r: ActionResult<FloorPlanReading>;
      const own = photos.filter((p) => p.file);
      if (read && demo && own.length === 0) {
        await new Promise((ok) => setTimeout(ok, 1200));
        r = { ok: true, data: demo };
      } else if (!read) {
        await new Promise((ok) => setTimeout(ok, 1200));
        r = { ok: true, data: SAMPLE };
      } else {
        const files = await Promise.all(own.map((p) => shrink(p.file!)));
        if (files.some((f) => !f)) {
          setError("열 수 없는 사진이 있어요. 휴대폰 사진(HEIC)은 JPG로 바꿔서 올려 주세요.");
          return;
        }
        const form = new FormData();
        for (const f of files) form.append("files", f!);
        r = await read(form);
      }
      if (!r.ok) return setError(r.message);
      setResult(r.data);
      setRooms(r.data.rooms);
      setPicks(
        Object.fromEntries(
          r.data.rooms.map((x) => [
            x.number,
            { number: x.number, state: x.taken ? "drop" : x.unsure ? "ask" : "keep" } satisfies Pick,
          ]),
        ),
      );
    });

  const floors = useMemo(() => {
    const map = new Map<string, FloorPlanRoom[]>();
    for (const r of rooms) {
      const key = r.floor === null ? "층 모름" : `${r.floor}층`;
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return [...map.entries()];
  }, [rooms]);

  const keep = rooms.filter((r) => picks[r.number]?.state === "keep");
  const asks = rooms.filter((r) => picks[r.number]?.state === "ask");
  const numbers = keep.map((r) => picks[r.number].number.trim());
  const dupNumber = numbers.find((n, i) => !n || numbers.indexOf(n) !== i);

  const setPick = (orig: string, patch: Partial<Pick>) => setPicks((p) => ({ ...p, [orig]: { ...p[orig], ...patch } }));

  const reset = () => {
    setResult(null);
    setRooms([]);
    setPicks({});
  };

  const submit = () =>
    onSubmit(
      keep.map((r) => ({
        number: picks[r.number].number.trim(),
        floor: r.floor ?? undefined,
        roomType: r.roomType ?? undefined,
      })),
    );

  /* ── 1. 사진 올리기, 읽는 중 ── */
  if (!result) {
    return (
      <Modal
        title="평면도 사진으로 객실 등록"
        desc="층마다 평면도를 한 장씩 올리면 AI가 층과 호수를 읽어요. 사진은 읽는 데만 쓰고 저장하지 않으며, 저장 전에 맞는지 보여 드려요."
        wide
        onClose={onClose}
        footer={
          <>
            <PmButton variant="ghost" onClick={onManual}>
              직접 입력할게요
            </PmButton>
            <PmButton variant="primary" disabled={reading || photos.length === 0} onClick={start}>
              {reading ? "읽는 중…" : photos.length ? `사진 ${photos.length}장 읽기` : "평면도 읽기"}
            </PmButton>
          </>
        }
      >
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
        {reading ? (
          <div className="op-plan__reading" role="status">
            <span className="op-plan__spin" aria-hidden />
            <strong>평면도를 읽고 있어요</strong>
            <p>사진 {photos.length}장, 30초쯤 걸려요.</p>
          </div>
        ) : (
          <div className="op-plan__photos">
            {photos.map((p, i) => (
              <figure key={p.url} className="op-plan__photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- 사용자가 고른 사진 미리보기 */}
                <img src={p.url} alt={`평면도 ${i + 1}`} />
                <button
                  type="button"
                  className="op-plan__x"
                  aria-label={`평면도 ${i + 1} 빼기`}
                  onClick={() => setPhotos((list) => list.filter((x) => x !== p))}
                >
                  <Icon name="close" size={14} />
                </button>
              </figure>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button type="button" className="op-plan__add" onClick={() => input.current?.click()}>
                <Icon name="photo" size={22} />
                <span>{photos.length ? "한 장 더" : "평면도 사진 고르기"}</span>
              </button>
            )}
          </div>
        )}
        {!reading && !read && (
          <p className="op-plan__hint">체험 모드라 예시 평면도(8~10층) 3장을 넣어 뒀어요. 바로 읽어 보세요.</p>
        )}
        {!reading && read && demo && photos.some((p) => !p.file) && (
          <p className="op-plan__hint">시험 계정이라 예시 평면도(8~10층) 3장을 넣어 뒀어요. 바로 읽어 보세요.</p>
        )}
        {!reading && read && !(demo && photos.some((p) => !p.file)) && (
          <p className="op-plan__hint">호수 글씨가 보이게 위에서 찍어 주세요. JPG, PNG 사진 {MAX_PHOTOS}장까지.</p>
        )}
        {error && <p className="pm-error">{error}</p>}
      </Modal>
    );
  }

  /* ── 2. 결과 확인 ── */
  const none = result.rooms.length === 0;
  return (
    <Modal
      title={none ? "호수를 찾지 못했어요" : `객실 ${result.rooms.length}개를 찾았어요`}
      desc={
        none
          ? result.engine === "manual"
            ? "AI 읽기가 아직 켜져 있지 않아요. 층과 호수 범위로 직접 넣어 주세요."
            : "호수 글씨가 잘 보이게 다시 찍거나, 직접 넣어 주세요."
          : asks.length
            ? `흐린 곳 ${asks.length}곳만 확인해 주세요. 빼고 싶은 방은 눌러서 빼요.`
            : "맞는지 보고 등록해 주세요. 빼고 싶은 방은 눌러서 빼요."
      }
      wide
      onClose={onClose}
      footer={
        none ? (
          <>
            <PmButton variant="ghost" onClick={reset}>
              다시 올리기
            </PmButton>
            <PmButton variant="primary" onClick={onManual}>
              직접 입력할게요
            </PmButton>
          </>
        ) : (
          <>
            <PmButton variant="ghost" onClick={reset}>
              다시 올리기
            </PmButton>
            <PmButton
              variant="primary"
              disabled={pending || asks.length > 0 || keep.length === 0 || Boolean(dupNumber)}
              onClick={submit}
            >
              {pending ? "저장 중…" : asks.length ? `${asks.length}곳 확인하면 등록` : `${keep.length}개 등록`}
            </PmButton>
          </>
        )
      }
    >
      {asks.length > 0 && (
        <ul className="op-plan__asks">
          {asks.map((r) => (
            <li key={r.number}>
              <input
                className="pm-input num"
                aria-label={`${r.number}호 호수 고치기`}
                maxLength={20}
                value={picks[r.number].number}
                onChange={(e) => setPick(r.number, { number: e.target.value })}
              />
              <span className="op-plan__why">{r.unsure}. 맞나요?</span>
              <PmButton size="sm" variant="navy" onClick={() => setPick(r.number, { state: "keep" })}>
                맞아요
              </PmButton>
              <PmButton size="sm" variant="quiet" onClick={() => setPick(r.number, { state: "drop" })}>
                빼기
              </PmButton>
            </li>
          ))}
        </ul>
      )}
      {!none && (
        <dl className="op-plan__floors">
          {floors.map(([floor, list]) => (
            <div key={floor}>
              <dt>{floor}</dt>
              <dd>
                {list.map((r) => {
                  const p = picks[r.number];
                  const label = p.number.trim() || r.number;
                  if (r.taken)
                    return (
                      <span key={r.number} className="op-plan__room is-taken" title="이미 등록된 호수라 빼요">
                        <span className="num">{label}</span> 이미 있음
                      </span>
                    );
                  return (
                    <button
                      key={r.number}
                      type="button"
                      className={cx(
                        "op-plan__room num",
                        p.state === "drop" && "is-off",
                        p.state === "ask" && "is-ask",
                        p.number !== r.number && "is-fixed",
                      )}
                      aria-pressed={p.state !== "drop"}
                      disabled={p.state === "ask"}
                      onClick={() => setPick(r.number, { state: p.state === "drop" ? "keep" : "drop" })}
                    >
                      {label}
                    </button>
                  );
                })}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {result.skipped.length > 0 && <p className="op-plan__hint">객실이 아니라서 뺀 곳: {result.skipped.join(", ")}</p>}
      {dupNumber !== undefined && (
        <p className="pm-error">같은 호수가 두 번 있거나 빈 호수가 있어요: {dupNumber || "빈 칸"}</p>
      )}
    </Modal>
  );
}
