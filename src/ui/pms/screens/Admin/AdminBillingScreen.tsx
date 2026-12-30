import Link from "next/link";
import type { AdminBilling } from "@/core";
import { formatNumber } from "@/shared";
import { Badge, Card, PageHead, Stat, StatRow, TableWrap, type BadgeTone } from "../../components";
import "./admin-office.css";

type PayStatus = AdminBilling["payments"][number]["status"];
const PAY: Record<PayStatus, { tone: BadgeTone; label: string }> = {
  PAID: { tone: "ok", label: "결제됨" },
  FAILED: { tone: "bad", label: "실패" },
  REFUNDED: { tone: "neutral", label: "환불" },
};
const won = (n: number) => `${formatNumber(n)}원`;
const dot = (d: string) => d.replaceAll("-", ".");

/** 구독 · 결제 — 요금제별 업장 수, 이번 달 결제, 체험 끝나는 곳, 결제 기록 */
export function AdminBillingScreen({ data, status }: { data: AdminBilling; status: PayStatus | "" }) {
  const mrr = data.plans.reduce((s, p) => s + p.mrr, 0);
  const pays = status ? data.payments.filter((p) => p.status === status) : data.payments;
  const chip = (id: PayStatus | "", label: string, n: number) => (
    <Link
      key={id || "all"}
      href={id ? `/admin/billing?status=${id}` : "/admin/billing"}
      className={status === id ? "ao-chip is-on" : "ao-chip"}
      aria-current={status === id ? "true" : undefined}
    >
      {label} <span className="num">{n}</span>
    </Link>
  );
  return (
    <div className="ao">
      <PageHead title="구독·결제" desc="요금제마다 몇 곳이 쓰는지, 이번 달 결제가 잘 됐는지 봐요." />
      <StatRow cols={4}>
        <Stat label="월 구독 매출" icon="money_bag" value={formatNumber(mrr)} suffix="원" foot="이용 중 요금제 합계" />
        <Stat label="이번 달 결제" icon="bank" value={formatNumber(data.month.paid)} suffix="원" />
        <Stat
          label="이번 달 결제 실패"
          icon="credit_card"
          value={data.month.failed}
          suffix="건"
          foot={data.month.failed ? "사장님께 카드 확인을 부탁해요" : "실패 없음"}
        />
        <Stat
          label="14일 안에 체험 끝남"
          icon="calendar"
          value={data.trialsEnding.length}
          suffix="곳"
          foot="유료 전환 전에 연락"
        />
      </StatRow>

      <div className="ao-grid ao-grid--wide">
        <Card title="요금제" flush>
          <TableWrap>
            <table className="pm-table">
              <thead>
                <tr>
                  <th>요금제</th>
                  <th className="is-num">월 요금</th>
                  <th className="is-num">체험</th>
                  <th className="is-num">이용 중</th>
                  <th className="is-num">결제 실패</th>
                  <th className="is-num">해지</th>
                  <th className="is-num">월 매출</th>
                </tr>
              </thead>
              <tbody>
                {data.plans.map((p) => (
                  <tr key={p.code}>
                    <td>
                      <strong>{p.name}</strong>
                      {!p.isAvailable && <small className="ad-sub">판매 안 함</small>}
                    </td>
                    <td className="is-num">{won(p.monthlyPrice)}</td>
                    <td className="is-num">{p.trial}</td>
                    <td className="is-num">{p.active}</td>
                    <td className="is-num">{p.pastDue ? <span className="ao-bad">{p.pastDue}</span> : 0}</td>
                    <td className="is-num is-muted">{p.cancelled}</td>
                    <td className="is-num">
                      <strong>{won(p.mrr)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>

        <Card title="체험 끝나는 곳" meta="14일 안">
          {data.trialsEnding.length === 0 ? (
            <p className="ao-empty">14일 안에 체험이 끝나는 업장이 없어요.</p>
          ) : (
            <ul className="ao-list">
              {data.trialsEnding.map((t) => (
                <li key={`${t.propertyId}-${t.planName}`}>
                  <Link href={`/admin/properties/${t.propertyId}`}>{t.propertyName}</Link>
                  <span className="is-muted">{t.planName}</span>
                  <span className="num">{dot(t.endsAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <h2 className="ao-h2">결제 기록</h2>
      <div className="ao-chips" role="group" aria-label="결제 거르기">
        {chip("", "전체", data.payments.length)}
        {chip("PAID", "결제됨", data.payments.filter((p) => p.status === "PAID").length)}
        {chip("FAILED", "실패", data.payments.filter((p) => p.status === "FAILED").length)}
        {chip("REFUNDED", "환불", data.payments.filter((p) => p.status === "REFUNDED").length)}
      </div>
      <Card flush>
        <TableWrap>
          <table className="pm-table">
            <thead>
              <tr>
                <th>처리 시각</th>
                <th>업장</th>
                <th>청구 월</th>
                <th>내용</th>
                <th className="is-num">금액</th>
                <th>결과</th>
              </tr>
            </thead>
            <tbody>
              {pays.length === 0 && (
                <tr>
                  <td colSpan={6} className="is-muted">
                    결제 기록이 없어요.
                  </td>
                </tr>
              )}
              {pays.map((p) => (
                <tr key={p.id}>
                  <td className="num is-muted">{dot(p.paidAt.slice(2))}</td>
                  <td>
                    <Link href={`/admin/properties/${p.propertyId}`} className="ad-row__open">
                      <strong>{p.propertyName}</strong>
                    </Link>
                  </td>
                  <td className="num">{p.month.replace("-", ".")}</td>
                  <td>{p.description}</td>
                  <td className="is-num">{won(p.amount)}</td>
                  <td>
                    <Badge tone={PAY[p.status].tone}>{PAY[p.status].label}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
        <p className="ad-foot">최근 200건이에요.</p>
      </Card>
    </div>
  );
}
