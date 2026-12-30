import Link from "next/link";
import type { AdminAudit, AdminOperatorRow } from "@/core";
import { Card, PageHead } from "../../components";
import "./admin-office.css";

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
/** "2026-12-30" → "12월 30일 (수)" */
function dayLabel(d: string) {
  const [, m, dd] = d.split("-").map(Number);
  const wd = new Date(`${d}T12:00:00+09:00`).getUTCDay();
  return `${m}월 ${dd}일 (${WEEK[wd]})`;
}

/** 대상으로 가는 길 — 업장만 상세가 있다 */
const targetHref = (type: string | null, id: string | null) => {
  if (!id) return null;
  if (type === "property") return `/admin/properties/${id}`;
  if (type === "inquiry") return "/admin/support?tab=inquiries";
  if (type === "announcement") return "/admin/notices";
  if (type === "admin") return "/admin/operators";
  if (type === "channel") return "/admin/support?tab=sync";
  return null;
};

/** 활동 기록 — 운영자가 백오피스에서 바꾼 것을 시간 순으로 */
export function AdminAuditScreen({
  data,
  operators,
  adminId,
}: {
  data: AdminAudit;
  operators: readonly AdminOperatorRow[];
  adminId: string;
}) {
  const days = new Map<string, AdminAudit["items"][number][]>();
  for (const r of data.items) {
    const d = r.at.slice(0, 10);
    days.set(d, [...(days.get(d) ?? []), r]);
  }
  const nextHref = data.next
    ? `/admin/audit?${new URLSearchParams({ ...(adminId ? { adminId } : {}), before: data.next }).toString()}`
    : null;
  return (
    <div className="ao">
      <PageHead
        title="활동 기록"
        desc="운영자가 담당 지정, 실증 지정, 공지, 계정 관리처럼 무언가를 바꾼 기록이에요. 보기만 한 것은 남지 않아요."
      />
      <form className="ad-search" action="/admin/audit" method="get">
        <select
          className="pm-input ad-search__owner"
          name="adminId"
          defaultValue={adminId}
          aria-label="운영자로 거르기"
        >
          <option value="">운영자 전체</option>
          {operators.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} ({o.loginId})
            </option>
          ))}
        </select>
        <button type="submit" className="ao-btn">
          보기
        </button>
      </form>
      <Card flush>
        {data.items.length === 0 ? (
          <p className="ao-empty ao-pad">아직 남은 기록이 없어요.</p>
        ) : (
          [...days.entries()].map(([d, rows]) => (
            <section key={d} className="ao-day">
              <h3 className="ao-day__head">{dayLabel(d)}</h3>
              <ul className="ao-log">
                {rows.map((r) => {
                  const href = targetHref(r.targetType, r.targetId);
                  return (
                    <li key={r.id}>
                      <span className="ao-log__time num">{r.at.slice(11)}</span>
                      <span className="ao-log__who">{r.admin?.name ?? "삭제된 운영자"}</span>
                      <span className="ao-log__what">{href ? <Link href={href}>{r.summary}</Link> : r.summary}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
        {nextHref && (
          <p className="ao-more">
            <Link href={nextHref}>이전 기록 더 보기</Link>
          </p>
        )}
      </Card>
    </div>
  );
}
