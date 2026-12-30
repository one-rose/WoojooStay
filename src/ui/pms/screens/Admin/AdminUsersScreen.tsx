import Link from "next/link";
import type { AdminLogin, AdminUserFilter, AdminUsers } from "@/core";
import { formatNumber } from "@/shared";
import { Badge, Card, PageHead, TableWrap } from "../../components";
import "./admin-office.css";

const LOGIN: Record<AdminLogin, string> = {
  KAKAO: "카카오",
  NAVER: "네이버",
  GOOGLE: "구글",
  APPLE: "애플",
  PHONE: "휴대폰",
};
const ROLE = { owner: "사장님", manager: "매니저", staff: "직원" } as const;
const FILTERS: { id: AdminUserFilter | ""; label: string }[] = [
  { id: "", label: "전체" },
  { id: "owner", label: "사장님" },
  { id: "staff", label: "매니저·직원" },
  { id: "social", label: "소셜 로그인" },
  { id: "dormant", label: "30일 넘게 미접속" },
];

const phone = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
const dot = (d: string) => d.replaceAll("-", ".");

/** 회원 — 사장님 앱에 가입한 사람. 이름 · 휴대폰 · 이메일로 찾는다 (서버에서 거른다) */
export function AdminUsersScreen({ data, q, filter }: { data: AdminUsers; q: string; filter: AdminUserFilter | "" }) {
  const href = (f: string) => {
    const s = new URLSearchParams();
    if (q) s.set("q", q);
    if (f) s.set("filter", f);
    const t = s.toString();
    return t ? `/admin/users?${t}` : "/admin/users";
  };
  return (
    <div className="ao">
      <PageHead title="회원" desc="사장님 앱에 가입한 사람이에요. 누가 어느 업장에서 어떤 권한인지 봐요." />
      <div className="ao-chips" role="group" aria-label="회원 거르기">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={href(f.id)}
            className={filter === f.id ? "ao-chip is-on" : "ao-chip"}
            aria-current={filter === f.id ? "true" : undefined}
          >
            {f.label}
          </Link>
        ))}
      </div>
      <form className="ad-search" action="/admin/users" method="get" role="search">
        {filter && <input type="hidden" name="filter" value={filter} />}
        <input
          className="pm-input ad-search__field"
          type="search"
          name="q"
          defaultValue={q}
          placeholder="이름, 휴대폰 번호, 이메일로 찾기"
          aria-label="회원 찾기"
        />
        <button type="submit" className="ao-btn">
          찾기
        </button>
        <span className="num ad-search__n">
          {formatNumber(data.total)}명{data.total > data.items.length ? `, 최근 ${data.items.length}명만 보여요` : ""}
        </span>
      </form>
      <Card flush>
        <TableWrap>
          <table className="pm-table">
            <thead>
              <tr>
                <th>이름</th>
                <th>휴대폰</th>
                <th>업장과 권한</th>
                <th>로그인</th>
                <th>가입일</th>
                <th>최근 접속</th>
                <th>마케팅</th>
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="is-muted">
                    {q ? `'${q}'(으)로 찾은 회원이 없어요.` : "회원이 없어요."}
                  </td>
                </tr>
              )}
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.name}</strong>
                    {u.email && <small className="ad-sub">{u.email}</small>}
                  </td>
                  <td className="num">{phone(u.phone)}</td>
                  <td>
                    {u.memberships.length === 0 ? (
                      <span className="is-muted">업장 없음</span>
                    ) : (
                      <ul className="ao-mem">
                        {u.memberships.map((m) => (
                          <li key={m.propertyId}>
                            <Link href={`/admin/properties/${m.propertyId}`}>{m.propertyName}</Link>
                            <span className="ao-mem__role">{ROLE[m.role]}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td>{u.logins.map((l) => LOGIN[l]).join(", ") || "-"}</td>
                  <td className="num">{dot(u.joined)}</td>
                  <td className="num is-muted">{u.lastLoginAt ? dot(u.lastLoginAt.slice(2)) : "접속 없음"}</td>
                  <td>{u.marketing ? <Badge tone="ok">동의</Badge> : <span className="is-muted">-</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </div>
  );
}
