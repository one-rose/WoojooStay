"use client";

import { useMemo, useState } from "react";
import type { RoomStatus, RoomUnit } from "@/core";
import { cx } from "@/shared";
import { Icon } from "../../components";
import { ROOM_LABEL } from "./ops-format";

/** 한 층에 한 줄로 놓을 최대 객실 수 — 넘으면 뒤쪽 줄로 */
const PER_ROW = 8;
/** 방 하나 크기 (가로 · 깊이 · 높이), 층 높이 */
const W = 1;
const D = 1.25;
const H = 0.82;
const FLOOR_H = 1;
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

type Box = { room: RoomUnit; level: number; x: number; y: number };
type Pt = [number, number];

/** 방 번호 순서 (숫자로) */
const byNumber = (a: RoomUnit, b: RoomUnit) => a.number.localeCompare(b.number, "ko", { numeric: true });

/**
 * 현장 업무 — 객실을 건물 모양으로 (3D 건물 보기).
 * 등록된 층 · 호수 · 상태로 그린다: 층마다 한 줄(많으면 여러 줄), 칸 색은 방 상태.
 * 층을 고르면 그 층만 진하게, 상태 거르기를 하면 해당 방만 진하게. 방을 누르면 평면 보기와 같은 처리 창.
 * three.js 없이 SVG 아이소메트릭 — 돌려 보기는 90도씩.
 */
export function Building3D({
  rooms,
  filter,
  onOpen,
}: {
  rooms: readonly RoomUnit[];
  filter: RoomStatus | "all";
  onOpen: (room: RoomUnit) => void;
}) {
  const [turn, setTurn] = useState(0);
  const [pick, setPick] = useState<string | null>(null);

  /** 층 이름(위에서 아래가 아니라 아래부터) · 층마다 놓을 자리 */
  const { levels, boxes, sizeX, sizeY } = useMemo(() => {
    const map = new Map<string, RoomUnit[]>();
    for (const r of rooms) {
      const key = r.floor === null ? "기타" : `${r.floor}F`;
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    const order = [...map.entries()].sort((a, b) => {
      const fa = a[1][0].floor ?? 9999;
      const fb = b[1][0].floor ?? 9999;
      return fa - fb;
    });
    const out: Box[] = [];
    let sizeX = 1;
    let sizeY = 1;
    order.forEach(([, list], level) => {
      [...list].sort(byNumber).forEach((room, i) => {
        const x = (i % PER_ROW) * W;
        const y = Math.floor(i / PER_ROW) * (D + 0.35);
        out.push({ room, level, x, y });
        sizeX = Math.max(sizeX, x + W);
        sizeY = Math.max(sizeY, y + D);
      });
    });
    return { levels: order.map(([k]) => k), boxes: out, sizeX, sizeY };
  }, [rooms]);

  /** 바닥 좌표를 90도씩 돌린다 (건물 가운데 기준) — 돌린 뒤의 사각형 */
  const rot = (x0: number, y0: number, x1: number, y1: number) => {
    const t = ((turn % 4) + 4) % 4;
    const f = ([x, y]: Pt): Pt =>
      t === 0 ? [x, y] : t === 1 ? [sizeY - y, x] : t === 2 ? [sizeX - x, sizeY - y] : [y, sizeX - x];
    const a = f([x0, y0]);
    const b = f([x1, y1]);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] as const;
  };
  const P = (x: number, y: number, z: number): Pt => [(x - y) * COS, (x + y) * SIN - z];
  const poly = (pts: Pt[]) => pts.map(([a, b]) => `${a.toFixed(3)},${b.toFixed(3)}`).join(" ");

  /** 상자 하나의 보이는 면: 윗면 · 앞-왼쪽 · 앞-오른쪽 */
  const faces = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) => ({
    top: poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]),
    left: poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)]),
    right: poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)]),
  });

  const pickLevel = pick === null ? -1 : levels.indexOf(pick);
  /** 고른 층보다 위층은 걷어 내고(지붕을 들어 올리듯), 아래층은 흐리게 */
  const hideFloor = (level: number) => pickLevel >= 0 && level > pickLevel;
  const dimFloor = (level: number) => pickLevel >= 0 && level < pickLevel;
  const dimRoom = (r: RoomUnit) => filter !== "all" && r.status !== filter;

  // 뒤에서 앞으로 그린다 (아래층 먼저, 같은 층에서는 먼 칸 먼저)
  const drawn = boxes
    .map((b) => {
      const [x0, y0, x1, y1] = rot(b.x + 0.06, b.y + 0.06, b.x + W - 0.06, b.y + D - 0.06);
      return { ...b, r: [x0, y0, x1, y1] as const };
    })
    .sort((a, b) => a.level - b.level || a.r[0] + a.r[1] - (b.r[0] + b.r[1]));

  const [sx0, sy0, sx1, sy1] = rot(-0.15, -0.15, sizeX + 0.15, sizeY + 0.15);
  const corners = levels.flatMap((_, l) => [
    P(sx0, sy0, l * FLOOR_H + 1),
    P(sx1, sy0, l * FLOOR_H),
    P(sx0, sy1, l * FLOOR_H - 0.2),
    P(sx1, sy1, l * FLOOR_H),
  ]);
  const minX = Math.min(...corners.map((c) => c[0])) - 1.1;
  const maxX = Math.max(...corners.map((c) => c[0])) + 0.3;
  const minY = Math.min(...corners.map((c) => c[1])) - 0.4;
  const maxY = Math.max(...corners.map((c) => c[1])) + 0.4;

  return (
    <div className="op-3d">
      <div className="op-3d__bar">
        <div className="op-3d__floors" role="group" aria-label="층 고르기">
          <button
            type="button"
            className={cx("op-3d__chip", pick === null && "is-on")}
            aria-pressed={pick === null}
            onClick={() => setPick(null)}
          >
            전체 층
          </button>
          {[...levels].reverse().map((f) => (
            <button
              key={f}
              type="button"
              className={cx("op-3d__chip num", pick === f && "is-on")}
              aria-pressed={pick === f}
              onClick={() => setPick(pick === f ? null : f)}
            >
              {f}
            </button>
          ))}
        </div>
        <button type="button" className="op-3d__turn" onClick={() => setTurn((t) => t + 1)}>
          <Icon name="sync" size={14} />
          돌려 보기
        </button>
      </div>
      <svg
        className="op-3d__svg"
        viewBox={`${minX.toFixed(2)} ${minY.toFixed(2)} ${(maxX - minX).toFixed(2)} ${(maxY - minY).toFixed(2)}`}
        role="group"
        aria-label={`객실 ${rooms.length}개를 건물 모양으로 본 그림`}
      >
        {levels.map((f, l) => {
          const z = l * FLOOR_H;
          const slab = faces(sx0, sy0, sx1, sy1, z - 0.07, z);
          const label = P(sx0, sy1, z + 0.35);
          return (
            <g key={f} className={cx("op-3d__level", dimFloor(l) && "is-dim", hideFloor(l) && "is-hide")}>
              <polygon className="op-3d__slab-t" points={slab.top} />
              <polygon className="op-3d__slab-s" points={slab.left} />
              <polygon className="op-3d__slab-s2" points={slab.right} />
              <text
                className={cx("op-3d__flabel", pick === f && "is-on")}
                x={label[0] - 0.35}
                y={label[1]}
                textAnchor="end"
              >
                {f}
              </text>
            </g>
          );
        })}
        {drawn.map((b) => {
          const z = b.level * FLOOR_H;
          const [x0, y0, x1, y1] = b.r;
          const fc = faces(x0, y0, x1, y1, z, z + H);
          const c = P((x0 + x1) / 2, (y0 + y1) / 2, z + H);
          const label = `${b.room.number}호 ${ROOM_LABEL[b.room.status].label}`;
          return (
            <g
              key={b.room.id}
              className={cx(
                "op-3d__room",
                `is-${b.room.status}`,
                (dimFloor(b.level) || dimRoom(b.room)) && "is-dim",
                hideFloor(b.level) && "is-hide",
              )}
              aria-hidden={hideFloor(b.level) || undefined}
              role="button"
              tabIndex={hideFloor(b.level) ? -1 : 0}
              aria-label={label}
              onClick={() => onOpen(b.room)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(b.room);
                }
              }}
            >
              <title>{label}</title>
              <polygon className="op-3d__l" points={fc.left} />
              <polygon className="op-3d__r" points={fc.right} />
              <polygon className="op-3d__t" points={fc.top} />
              <text className="op-3d__no" x={c[0]} y={c[1] + 0.09} textAnchor="middle">
                {b.room.number}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="op-3d__hint">방을 누르면 처리 창이 열려요. 칸 색은 방 상태예요.</p>
    </div>
  );
}
