"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AdminProperty, PropertyType } from "@/core";
import { Badge, Card, TableWrap, Tag } from "../../components";
import { AxTextField } from "../../components/Astryx";

const TYPE: Record<PropertyType, string> = {
  hotel: "호텔",
  motel: "모텔",
  pension: "펜션",
  guesthouse: "게스트하우스",
};
const PLAN: Record<string, string> = { review: "리뷰", ledger: "매출장부", staff: "알바", expense: "지출" };

/** "2026-11-21 08:12" → "11.21 08:12" */
const short = (t: string | null | undefined) => (t ? t.slice(5).replace("-", ".") : null);
const ownerKey = (r: AdminProperty) => r.ownerId ?? `${r.owner ?? ""}|${r.ownerPhone ?? ""}`;

/** 사장님 단위로 묶기 — 사장님 id(없으면 이름+번호)별 */
function byOwner(rows: readonly AdminProperty[]) {
  const groups = new Map<string, { owner: string; phone?: string; rows: AdminProperty[] }>();
  for (const r of rows) {
    const key = ownerKey(r);
    const g = groups.get(key) ?? { owner: r.owner ?? "사장님 없음", phone: r.ownerPhone, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }
  return [...groups.entries()].sort((a, b) => b[1].rows.length - a[1].rows.length);
}

type Filter = "all" | "issue" | "onboarding" | "pilot" | "stuck";

/**
 * 업장 목록 — 이름 · 사장님 · 휴대폰으로 찾고, 사장님별로 묶어 본다.
 * hrefBase 가 있으면 줄을 누르면 상세 화면으로, 없으면 onOpen(체험 모드 모달).
 */
export function AdminPropertyTable({
  rows,
  hrefBase,
  onOpen,
}: {
  rows: readonly AdminProperty[];
  /** 상세 화면 주소 앞부분 (예: /admin/properties/) — 서버 화면에서 함수 대신 넘긴다 */
  hrefBase?: string;
  onOpen?: (row: AdminProperty) => void;
}) {
  const [query, setQuery] = useState("");
  const [grouped, setGrouped] = useState(false);
  const [ownerFilter, setOwnerFilter] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const owners = useMemo(() => byOwner(rows).filter(([, g]) => g.rows.length > 1), [rows]);
  const counts = useMemo(
    () => ({
      all: rows.length,
      issue: rows.filter((p) => p.syncErrors > 0).length,
      onboarding: rows.filter((p) => p.plans.length === 0).length,
      pilot: rows.filter((p) => p.pilotGroup).length,
      stuck: rows.filter((p) => p.activation?.blocked).length,
    }),
    [rows],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, "");
    let base = ownerFilter ? rows.filter((p) => ownerKey(p) === ownerFilter) : rows;
    if (filter === "issue") base = base.filter((p) => p.syncErrors > 0);
    if (filter === "onboarding") base = base.filter((p) => p.plans.length === 0);
    if (filter === "pilot") base = base.filter((p) => p.pilotGroup);
    if (filter === "stuck") base = base.filter((p) => p.activation?.blocked);
    if (!q) return base;
    const digits = q.replace(/\D/g, "");
    return base.filter(
      (p) =>
        p.name.toLowerCase().replace(/\s+/g, "").includes(q) ||
        (p.owner ?? "").replace(/\s+/g, "").includes(q) ||
        (digits.length >= 3 && (p.ownerPhone ?? "").replace(/\D/g, "").includes(digits)),
    );
  }, [rows, query, ownerFilter, filter]);
  const tableGroups: ReturnType<typeof byOwner> = grouped ? byOwner(shown) : [["", { owner: "", rows: [...shown] }]];
  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: "전체" },
    { id: "issue", label: "연동 오류" },
    { id: "stuck", label: "단계에서 멈춤" },
    { id: "onboarding", label: "온보딩 중" },
    { id: "pilot", label: "실증" },
  ];

  const nameCell = (p: AdminProperty) =>
    hrefBase ? (
      <Link href={`${hrefBase}${p.id}`} className="ad-row__open">
        <strong>{p.name}</strong>
      </Link>
    ) : (
      <button type="button" className="ad-row__open" onClick={() => onOpen?.(p)}>
        <strong>{p.name}</strong>
      </button>
    );

  return (
    <>
      <div className="ao-chips" role="group" aria-label="업장 거르기">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className={filter === c.id ? "ao-chip is-on" : "ao-chip"}
            aria-pressed={filter === c.id}
            onClick={() => setFilter(c.id)}
          >
            {c.label} <span className="num">{counts[c.id]}</span>
          </button>
        ))}
      </div>
      <div className="ad-search">
        <AxTextField
          label="업장 찾기"
          labelHidden
          type="search"
          value={query}
          onChange={setQuery}
          placeholder="업장명, 사장님 이름, 휴대폰 번호로 찾기"
          className="ad-search__field"
        />
        {owners.length > 0 && (
          <select
            className="pm-input ad-search__owner"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            aria-label="사장님으로 거르기"
          >
            <option value="">사장님 전체</option>
            {owners.map(([key, g]) => (
              <option key={key} value={key}>
                {g.owner} ({g.rows.length}곳)
              </option>
            ))}
          </select>
        )}
        <label className="ad-search__group">
          <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} /> 사장님별로 묶기
        </label>
        <span className="num ad-search__n">{shown.length}곳</span>
      </div>
      <Card flush>
        <TableWrap>
          <table className="pm-table">
            <thead>
              <tr>
                <th>업장</th>
                <th>유형</th>
                <th>지역</th>
                <th>구독</th>
                <th className="is-num">채널</th>
                <th>연동</th>
                <th>활성화</th>
                <th>최근 접속</th>
                <th>가입일</th>
                <th>담당</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={10} className="is-muted">
                    찾는 업장이 없어요.
                  </td>
                </tr>
              )}
              {tableGroups.map(([key, g]) => [
                grouped && (
                  <tr key={`g-${key}`} className="ad-group">
                    <th colSpan={10} scope="rowgroup">
                      {g.owner}
                      {g.phone && (
                        <span className="num"> {g.phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3")}</span>
                      )}
                      <span className="ad-group__n num">{g.rows.length}곳</span>
                    </th>
                  </tr>
                ),
                ...g.rows.map((p) => (
                  <tr key={p.id} className="ad-row">
                    <td>
                      {nameCell(p)}
                      {p.owner && !grouped && <small className="ad-sub">{p.owner}</small>}
                      {p.pilotGroup && <small className="ad-sub">실증 {p.pilotGroup}</small>}
                    </td>
                    <td>{TYPE[p.type]}</td>
                    <td className="is-muted">{p.region}</td>
                    <td>
                      {p.plans.length ? (
                        <span className="ad-plans">
                          {p.plans.map((x) => (
                            <Tag key={x}>{PLAN[x]}</Tag>
                          ))}
                        </span>
                      ) : (
                        <Badge tone="warn">온보딩 중</Badge>
                      )}
                    </td>
                    <td className="is-num">{p.channels}</td>
                    <td>
                      {p.syncErrors ? (
                        <Badge tone="bad" dot>
                          오류 {p.syncErrors}
                        </Badge>
                      ) : p.channels ? (
                        <span className="is-muted">정상</span>
                      ) : (
                        <span className="is-muted">-</span>
                      )}
                    </td>
                    <td>
                      {!p.activation ? (
                        <span className="is-muted">-</span>
                      ) : p.activation.blocked ? (
                        <Badge tone="warn">
                          {p.activation.steps.find((x) => x.key === p.activation?.blocked)?.label} 전
                        </Badge>
                      ) : (
                        <span className="is-muted">첫 답글까지</span>
                      )}
                    </td>
                    <td className="num is-muted">
                      {short(p.lastLoginOwner) ?? (p.ownerId ? "접속 없음" : "-")}
                      {p.lastLoginManager && <small className="ad-sub">매니저 {short(p.lastLoginManager)}</small>}
                    </td>
                    <td className="num">{p.joined.replaceAll("-", ".")}</td>
                    <td>{p.manager}</td>
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </>
  );
}
