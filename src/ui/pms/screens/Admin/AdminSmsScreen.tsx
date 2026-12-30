import Link from "next/link";
import type { AdminSmsLog, SmsKind, SmsStatus } from "@/core";
import { formatNumber } from "@/shared";
import { Badge, Card, PageHead, Stat, StatRow, TableWrap, type BadgeTone } from "../../components";
import "./admin-office.css";

export const SMS_KIND: Record<SmsKind, string> = {
  VERIFY: "인증번호",
  INVITE: "직원 초대",
  CONTRACT: "근로계약서",
  PAYROLL: "급여명세",
  ALERT: "급한 알림",
};
const STATUS: Record<SmsStatus, { tone: BadgeTone; label: string }> = {
  SENT: { tone: "ok", label: "보냄" },
  FAILED: { tone: "bad", label: "실패" },
  BLOCKED: { tone: "warn", label: "한도로 멈춤" },
};
const CHANNEL = { SMS: "문자", ATA: "알림톡", LOG: "개발용" } as const;
const md = (d: string) => d.slice(5).replace("-", ".");

/** 문자 발송 기록 — 오늘 쓴 양과 하루 한도, 최근 날짜별, 한 통씩 (번호는 끝 4자리만) */
export function AdminSmsScreen({
  data,
  days,
  kind,
  status,
}: {
  data: AdminSmsLog;
  days: number;
  kind: SmsKind | "";
  status: SmsStatus | "";
}) {
  const { today } = data;
  const pct = Math.min(100, Math.round((today.sent / today.limit) * 100));
  const near = today.sent >= today.reserveFrom;
  const href = (p: { days?: number; kind?: string; status?: string }) => {
    const q = new URLSearchParams();
    const d = p.days ?? days;
    if (d !== 7) q.set("days", String(d));
    const k = p.kind ?? kind;
    if (k) q.set("kind", k);
    const s = p.status ?? status;
    if (s) q.set("status", s);
    const qs = q.toString();
    return `/admin/sms${qs ? `?${qs}` : ""}`;
  };
  const max = Math.max(1, ...data.days.map((d) => d.sent + d.failed + d.blocked));

  return (
    <div className="ao">
      <PageHead
        title="문자 발송"
        desc="인증번호, 직원 초대, 근로계약서, 급여명세, 급한 알림으로 나간 문자예요. 번호는 끝 4자리만 남겨요."
      />
      {near && (
        <p className="ad-note is-bad" role="status">
          오늘 문자가 하루 한도의 80%를 넘었어요. 지금은 인증번호만 보내고 초대·계약서·급여·알림 문자는 내일 다시
          나가요.
        </p>
      )}
      <StatRow cols={4}>
        <Stat
          label="오늘 보낸 문자"
          icon="speech_balloon"
          value={formatNumber(today.sent)}
          suffix="통"
          foot={`하루 한도의 ${pct}%`}
        />
        <Stat
          label="하루 한도"
          icon="hourglass_not_done"
          value={formatNumber(today.limit)}
          suffix="통"
          foot={`${formatNumber(today.reserveFrom)}통부터 인증번호만`}
        />
        <Stat
          label="오늘 한도로 멈춤"
          icon="alarm_clock"
          value={formatNumber(today.blocked)}
          suffix="통"
          foot={today.blocked ? "내일 다시 보내 주세요" : "멈춘 문자 없음"}
        />
        <Stat
          label={`최근 ${days}일 실패`}
          icon="check_mark_button"
          value={formatNumber(data.days.reduce((a, d) => a + d.failed, 0))}
          suffix="통"
          foot="번호 오류, 발송 업체 오류"
        />
      </StatRow>

      <Card title="날짜별" meta={`최근 ${days}일`}>
        <div className="ao-chips" role="group" aria-label="기간">
          {[7, 30, 90].map((d) => (
            <Link key={d} href={href({ days: d })} className={days === d ? "ao-chip is-on" : "ao-chip"}>
              {d}일
            </Link>
          ))}
        </div>
        <ul className="ao-smsdays">
          {data.days.slice(-14).map((d) => (
            <li key={d.day}>
              <span className="ao-smsdays__d num">{md(d.day)}</span>
              <span className="ao-smsdays__bar" aria-hidden="true">
                {d.sent > 0 && <i className="is-sent" style={{ width: `${(d.sent / max) * 100}%` }} />}
                {d.failed > 0 && <i className="is-failed" style={{ width: `${(d.failed / max) * 100}%` }} />}
                {d.blocked > 0 && <i className="is-blocked" style={{ width: `${(d.blocked / max) * 100}%` }} />}
              </span>
              <span className="ao-smsdays__n num">
                {formatNumber(d.sent)}
                {d.failed > 0 && <em className="ao-bad">, 실패 {d.failed}</em>}
                {d.blocked > 0 && <em className="ao-warn">, 멈춤 {d.blocked}</em>}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <div className="ao-chips" role="group" aria-label="종류로 거르기">
        <Link href={href({ kind: "" })} className={!kind ? "ao-chip is-on" : "ao-chip"}>
          모든 종류
        </Link>
        {(Object.keys(SMS_KIND) as SmsKind[]).map((k) => (
          <Link key={k} href={href({ kind: k })} className={kind === k ? "ao-chip is-on" : "ao-chip"}>
            {SMS_KIND[k]}
          </Link>
        ))}
        <span className="ao-chips__gap" aria-hidden="true" />
        <Link href={href({ status: "" })} className={!status ? "ao-chip is-on" : "ao-chip"}>
          모든 결과
        </Link>
        {(Object.keys(STATUS) as SmsStatus[]).map((s) => (
          <Link key={s} href={href({ status: s })} className={status === s ? "ao-chip is-on" : "ao-chip"}>
            {STATUS[s].label}
          </Link>
        ))}
      </div>

      <Card flush>
        {data.items.length === 0 ? (
          <p className="ao-empty ao-pad">이 조건으로 보낸 문자가 없어요.</p>
        ) : (
          <TableWrap>
            <table className="pm-table">
              <thead>
                <tr>
                  <th>보낸 때</th>
                  <th>종류</th>
                  <th>방식</th>
                  <th>받는 번호</th>
                  <th>결과</th>
                  <th>실패 까닭</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id}>
                    <td className="num is-muted">{m.at.slice(5).replace("-", ".")}</td>
                    <td>{SMS_KIND[m.kind] ?? m.kind}</td>
                    <td>{CHANNEL[m.channel]}</td>
                    <td className="num">···{m.phoneTail}</td>
                    <td>
                      <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
                    </td>
                    <td className="is-muted ao-wrap">{m.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
      {data.items.length >= 300 && <p className="ao-hint">최근 300통까지만 보여요. 기간이나 종류를 좁혀 보세요.</p>}
    </div>
  );
}
