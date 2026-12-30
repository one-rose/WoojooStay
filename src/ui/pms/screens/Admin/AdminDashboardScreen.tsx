import Link from "next/link";
import type { AdminDashboard } from "@/core";
import { formatNumber } from "@/shared";
import { Card, Icon, PageHead, Stat, StatRow, type IconName } from "../../components";
import "./admin-office.css";

/** 12,345,000 → "1,234만" */
const man = (won: number) => (won >= 10_000 ? `${formatNumber(Math.round(won / 10_000))}만` : formatNumber(won));
/** "2026-12-28" → "12.28" */
const md = (iso: string) => iso.slice(5).replace("-", ".");

/** 운영자 대시보드 — 숫자 · 12주 추이 · 활성화 단계 · 오늘 할 일 */
export function AdminDashboardScreen({ data }: { data: AdminDashboard }) {
  const { kpi, todo } = data;
  const todos: {
    label: string;
    count: number;
    /** 숫자 대신 보여 줄 말 */
    text?: string;
    href: string;
    icon: IconName;
    tone: "bad" | "warn" | "info";
  }[] = [
    { label: "연락할 업장", count: todo.attention, href: "/admin/support", icon: "staff", tone: "warn" },
    { label: "수집이 멈춘 채널", count: todo.syncIssues, href: "/admin/support?tab=sync", icon: "sync", tone: "bad" },
    {
      label: "새 도입 문의",
      count: todo.newInquiries,
      href: "/admin/support?tab=inquiries",
      icon: "inbox",
      tone: "info",
    },
    {
      label: "최근 30일 결제 실패",
      count: todo.failedPayments,
      href: "/admin/billing?status=FAILED",
      icon: "settle",
      tone: "bad",
    },
    { label: "7일 안에 체험 끝남", count: todo.trialsEnding, href: "/admin/billing", icon: "calendar", tone: "info" },
    { label: "해결 안 된 서버 오류", count: todo.serverErrors ?? 0, href: "/admin/errors", icon: "alert", tone: "bad" },
    {
      label: "문자 하루 한도 80% 넘음",
      count: todo.smsNearLimit ? 1 : 0,
      text: "인증번호만",
      href: "/admin/sms",
      icon: "phone",
      tone: "warn",
    },
  ];
  const open = todos.filter((t) => t.count > 0);
  const max = Math.max(1, ...data.trend.map((w) => Math.max(w.properties, w.users)));
  const signup = data.funnel[0]?.count || 0;

  return (
    <div className="ao">
      <PageHead
        title="대시보드"
        desc={`${data.today.replaceAll("-", ".")} 기준이에요. 숫자를 누르면 해당 화면으로 가요.`}
      />
      <StatRow cols={4}>
        <Stat
          label="가입 업장"
          icon="broom"
          value={formatNumber(kpi.properties)}
          suffix="곳"
          foot={`최근 7일 +${kpi.newProperties}`}
          href="/admin/properties"
        />
        <Stat
          label="회원"
          icon="person"
          value={formatNumber(kpi.users)}
          suffix="명"
          foot={`7일 안에 접속 ${formatNumber(kpi.activeUsers7)}명`}
          href="/admin/users"
        />
        <Stat
          label="유료 업장"
          icon="check_mark_button"
          value={formatNumber(kpi.paying)}
          suffix="곳"
          foot={`무료 체험 ${kpi.trial}곳${kpi.pastDue ? `, 결제 실패 ${kpi.pastDue}곳` : ""}`}
          href="/admin/billing"
        />
        <Stat
          label="월 구독 매출"
          icon="money_bag"
          value={man(kpi.mrr)}
          suffix="원"
          foot="이용 중 요금제 합계"
          href="/admin/billing"
        />
      </StatRow>

      <div className="ao-grid">
        <Card title="오늘 할 일" meta={open.length ? `${open.length}가지` : undefined}>
          {open.length === 0 ? (
            <p className="ao-empty">
              <Icon name="check" size={18} /> 지금 처리할 일이 없어요.
            </p>
          ) : (
            <ul className="ao-todo">
              {open.map((t) => (
                <li key={t.label}>
                  <Link href={t.href} className={`ao-todo__row is-${t.tone}`}>
                    <span className="ao-todo__icon" aria-hidden>
                      <Icon name={t.icon} size={16} />
                    </span>
                    <span className="ao-todo__label">{t.label}</span>
                    <strong className="num">{t.text ?? t.count}</strong>
                    <Icon name="chevron" size={16} className="ao-todo__go" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="주별 새 가입" meta="최근 12주">
          <div className="ao-legend" aria-hidden>
            <span className="is-prop">업장</span>
            <span className="is-user">회원</span>
          </div>
          <div className="ao-bars" role="img" aria-label="최근 12주 새 업장과 새 회원 수">
            {data.trend.map((w) => (
              <div key={w.week} className="ao-bars__col">
                <div className="ao-bars__pair">
                  <span
                    className="ao-bars__bar is-prop"
                    style={{ height: `${(w.properties / max) * 100}%` }}
                    title={`${md(w.week)} 주 업장 ${w.properties}곳`}
                  />
                  <span
                    className="ao-bars__bar is-user"
                    style={{ height: `${(w.users / max) * 100}%` }}
                    title={`${md(w.week)} 주 회원 ${w.users}명`}
                  />
                </div>
                <span className="ao-bars__x num">{md(w.week)}</span>
              </div>
            ))}
          </div>
          <table className="pm-sr">
            <caption>주별 새 업장과 새 회원</caption>
            <thead>
              <tr>
                <th>주</th>
                <th>업장</th>
                <th>회원</th>
              </tr>
            </thead>
            <tbody>
              {data.trend.map((w) => (
                <tr key={w.week}>
                  <td>{w.week}</td>
                  <td>{w.properties}</td>
                  <td>{w.users}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <Card title="활성화 단계" meta="업장마다 어디까지 왔는지">
        <ol className="ao-funnel">
          {data.funnel.map((f, i) => {
            const pct = signup ? Math.round((f.count / signup) * 100) : 0;
            return (
              <li key={f.key}>
                <span className="ao-funnel__step num">{i + 1}</span>
                <span className="ao-funnel__label">{f.label}</span>
                <span className="ao-funnel__track">
                  <span className="ao-funnel__fill" style={{ width: `${pct}%` }} />
                </span>
                <span className="ao-funnel__n num">
                  {formatNumber(f.count)}곳 <small>{pct}%</small>
                </span>
              </li>
            );
          })}
        </ol>
        <p className="ao-foot">
          가입한 업장을 100%로 봐요. 막힌 업장은 <Link href="/admin/support">고객 지원</Link>의 연락할 곳에 있어요.
        </p>
      </Card>
    </div>
  );
}
