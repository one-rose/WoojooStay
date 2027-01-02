"use client";

import { useCallback, useEffect, useState } from "react";
import type { ActionResult, BuildingFloor, PropertyBuilding } from "@/core";
import { Modal } from "../Modal/Modal";
import { PmButton } from "../PmButton/PmButton";
import "./building.css";

export type BuildingLoader = (refresh: boolean) => Promise<ActionResult<PropertyBuilding>>;

const VALLEY_URL = process.env.NEXT_PUBLIC_VALLEY_URL || "https://valley.woojoofintech.com";

const n = (v: number) => v.toLocaleString("ko-KR");

/** "2009-06-18" → "2009. 6. 18 (17년)" — 햇수는 오늘 기준 */
function approved(d: string | null) {
  if (!d) return null;
  const [y, m, day] = d.split("-").map(Number);
  if (!y || !m || !day) return d;
  const now = new Date();
  const years =
    now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < day) ? 1 : 0);
  return `${y}. ${m}. ${day} (${years}년)`;
}

function checkedAt(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 확인`;
}

interface FloorRow {
  label: string;
  purpose: string;
  rooms: number;
}

/**
 * 층별 구성 — 위층부터. 용도와 등록 객실 수가 같은 층이 이어지면 "2~7층" 한 줄로.
 * 층 용도는 건축물대장, 객실 수는 현장 업무에 등록된 객실.
 */
function floorRows(floors: readonly BuildingFloor[], byFloor: PropertyBuilding["rooms"]["byFloor"]): FloorRow[] {
  const count = (no: number) => byFloor.find((f) => f.floor === no)?.count ?? 0;
  const top = [...floors].sort((a, b) => b.no - a.no);
  const rows: (FloorRow & { hi: number; lo: number; each: number })[] = [];
  for (const f of top) {
    const c = count(f.no);
    const prev = rows[rows.length - 1];
    // 지상끼리만, 바로 아래층이면서 용도 · 객실 수가 같으면 합친다
    if (prev && f.no > 0 && prev.lo === f.no + 1 && prev.purpose === f.purpose && prev.each === c) {
      prev.lo = f.no;
      prev.rooms += c;
      prev.label = `${prev.lo}~${prev.hi}층`;
      continue;
    }
    rows.push({ label: f.label, purpose: f.purpose || "—", rooms: c, hi: f.no, lo: f.no, each: c });
  }
  // 건축물대장에 없는 층에 등록된 객실 (층을 안 적었거나 대장과 층이 다를 때)
  const known = new Set(floors.map((f) => f.no));
  for (const f of byFloor)
    if (f.floor == null || !known.has(f.floor))
      rows.push({
        label: f.floor == null ? "층 미지정" : `${f.floor}층`,
        purpose: "대장에 없는 층",
        rooms: f.count,
        hi: 0,
        lo: 0,
        each: f.count,
      });
  return rows.map(({ label, purpose, rooms, each, hi, lo }) => ({
    label,
    purpose: hi !== lo && each > 0 ? `${purpose} (층마다 ${each}실)` : purpose,
    rooms,
  }));
}

const STATUS_TEXT: Record<Exclude<PropertyBuilding["status"], "ok">, string> = {
  none: "건축물대장에 이 주소의 건물이 없어요. 설정에서 업장 주소를 번지까지 정확히 적었는지 확인해 주세요.",
  error: "건축물대장을 불러오지 못했어요. 잠시 뒤 다시 불러와 주세요.",
  off: "건물 정보 불러오기를 준비하고 있어요. 곧 업장 주소로 자동으로 채워져요.",
};

/** 건물 현황 내용 — 설정 카드와 현황 창이 같이 쓴다 */
export function BuildingSummary({ data }: { data: PropertyBuilding }) {
  const t = data.title;
  if (data.status !== "ok" || !t)
    return <p className="pm-bld__empty">{STATUS_TEXT[data.status === "ok" ? "none" : data.status]}</p>;
  const rooms = data.rooms.listed || data.rooms.registered;
  const floorsText = [t.floorsAbove != null && `지상 ${t.floorsAbove}`, t.floorsBelow ? `지하 ${t.floorsBelow}` : null]
    .filter(Boolean)
    .join(" / ");
  const facts: [string, string | null][] = [
    [
      "주용도",
      [t.mainPurpose, t.etcPurpose && t.etcPurpose !== t.mainPurpose ? t.etcPurpose : null]
        .filter(Boolean)
        .join(", ") || null,
    ],
    ["연면적", t.totalAreaM2 != null ? `${n(Math.round(t.totalAreaM2 * 10) / 10)}㎡` : null],
    ["사용승인", approved(t.approvedAt)],
    ["구조", t.structure],
    ["주차", t.parking != null ? `${n(t.parking)}대` : null],
  ];
  const rows = floorRows(data.floors, data.rooms.byFloor);
  const mismatch = data.rooms.listed > 0 && data.rooms.listed !== data.rooms.registered;
  return (
    <div className="pm-bld">
      <dl className="pm-bld__tiles">
        <div>
          <dt>층수</dt>
          <dd>{floorsText || "—"}</dd>
        </div>
        <div>
          <dt>객실</dt>
          <dd>{n(rooms)}실</dd>
        </div>
        <div>
          <dt>엘리베이터</dt>
          <dd>{t.elevators != null ? `${n(t.elevators)}대` : "—"}</dd>
        </div>
      </dl>
      {mismatch && (
        <p className="pm-bld__warn">
          업장 정보에는 {n(data.rooms.registered)}실, 현장 업무에 등록된 객실은 {n(data.rooms.listed)}실이에요. 둘 중
          하나를 맞춰 주세요.
        </p>
      )}
      <h3 className="pm-bld__h">건물</h3>
      <dl className="pm-bld__facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {rows.length > 0 && (
        <>
          <h3 className="pm-bld__h">층별 구성</h3>
          <p className="pm-bld__note">층 용도는 건축물대장, 객실 수는 현장 업무에 등록된 객실 기준이에요.</p>
          <table className="pm-bld__floors">
            <thead>
              <tr>
                <th scope="col">층</th>
                <th scope="col">용도</th>
                <th scope="col">객실</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{r.purpose}</td>
                  <td>{r.rooms ? `${n(r.rooms)}실` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

/** 처음 열 때 불러오고, 다시 불러오기는 버튼으로 */
export function useBuilding(load: BuildingLoader | undefined) {
  const [data, setData] = useState<PropertyBuilding | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(!!load);
  const apply = useCallback((r: ActionResult<PropertyBuilding>) => {
    setBusy(false);
    if (r.ok) {
      setData(r.data);
      setError("");
    } else setError(r.message);
  }, []);
  useEffect(() => {
    if (!load) return;
    let alive = true;
    void load(false).then((r) => alive && apply(r));
    return () => {
      alive = false;
    };
  }, [load, apply]);
  const reload = () => {
    if (!load) return;
    setBusy(true);
    void load(true).then(apply);
  };
  return { data, error, busy, reload };
}

/** 주소 한 줄 — "도로명 주소, 건축물대장 기준, 1월 2일 확인" */
export function BuildingSource({ data }: { data: PropertyBuilding }) {
  const parts = [
    data.roadAddress || data.address,
    data.status === "ok" ? "건축물대장 기준" : null,
    checkedAt(data.fetchedAt),
  ];
  return <>{parts.filter(Boolean).join(", ")}</>;
}

/** 사이드바 "현황" 을 누르면 뜨는 창 */
export function BuildingDialog({ name, load, onClose }: { name: string; load: BuildingLoader; onClose: () => void }) {
  const { data, error, busy, reload } = useBuilding(load);
  return (
    <Modal
      title={`${name} 건물 현황`}
      desc={data ? <BuildingSource data={data} /> : "건축물대장을 불러오는 중이에요."}
      onClose={onClose}
      footer={
        <>
          <PmButton variant="ghost" icon="sync" onClick={reload} disabled={busy}>
            {busy ? "불러오는 중" : "다시 불러오기"}
          </PmButton>
          <PmButton variant="primary" icon="external" href={`${VALLEY_URL}/app`}>
            우주밸리에서 자세히 보기
          </PmButton>
        </>
      }
    >
      {error && <p className="pm-bld__empty">{error}</p>}
      {data ? (
        <BuildingSummary data={data} />
      ) : (
        !error && (
          <p className="pm-bld__empty" aria-busy="true">
            불러오는 중…
          </p>
        )
      )}
    </Modal>
  );
}
