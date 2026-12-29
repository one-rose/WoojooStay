import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/shared";
import { Icon, type IconName } from "../Icon/Icon";
import "./stat.css";

interface StatDelta {
  /** 증감률(%) — null 이면 표시하지 않음 */
  rate: number | null;
  /** 앞에 붙는 말 ("어제보다", "전월보다") */
  label: string;
  /** 줄어드는 게 좋은 값(지출 등)이면 "down" */
  good?: "up" | "down";
}

interface StatProps {
  label: string;
  value: ReactNode;
  /** "₩" 등 숫자 앞 단위 */
  prefix?: string;
  /** "건" 등 숫자 뒤 단위 */
  suffix?: string;
  /** 증감 — 색 글자로만 (+12.3% / −4.1%) */
  delta?: StatDelta;
  /** 아래 보조 한 줄 */
  foot?: ReactNode;
  /** 칸 전체를 링크로 */
  href?: string;
  /** 숫자 대신 글자 값 ("연결 안 됨") — 큰 숫자 크기 대신 15px/600 (D-23) */
  text?: boolean;
  /** 칸 전체를 버튼으로 (같은 화면 안에서 정렬 · 이동) */
  onClick?: () => void;
  /** 왼쪽 위 작은 선 아이콘 (옅은 색 네모 안) — 예전 3D 그림 이름도 받아 같은 뜻의 선 아이콘으로 */
  icon?: string;
}

/** 예전 3D 그림 이름 → 선 아이콘 + 색 (색은 같은 밝기의 옅은 면) */
const ICON: Record<string, { name: IconName; tone: "orange" | "blue" | "green" | "violet" | "teal" }> = {
  money_bag: { name: "ledger", tone: "orange" },
  chart_increasing: { name: "compare", tone: "orange" },
  speech_balloon: { name: "review", tone: "blue" },
  bank: { name: "settle", tone: "green" },
  credit_card: { name: "settle", tone: "green" },
  broom: { name: "door", tone: "teal" },
  person: { name: "staff", tone: "violet" },
  alarm_clock: { name: "history", tone: "violet" },
  hourglass_not_done: { name: "history", tone: "violet" },
  calendar: { name: "calendar", tone: "blue" },
  spiral_calendar: { name: "calendar", tone: "blue" },
  check_mark_button: { name: "check", tone: "green" },
};

function formatRate(rate: number) {
  const abs = Math.abs(rate).toFixed(1);
  return rate > 0 ? `+${abs}%` : rate < 0 ? `−${abs}%` : "0.0%";
}

/** 요약 띠의 한 칸 — 작은 라벨 · 큰 숫자 · 보조 한 줄 */
export function Stat({ label, value, prefix, suffix, delta, foot, href, text, icon, onClick }: StatProps) {
  const ic = icon ? ICON[icon] : undefined;
  const showDelta = delta && delta.rate !== null;
  const good = showDelta && (delta.good === "down" ? delta.rate! < 0 : delta.rate! > 0);
  const bad = showDelta && (delta.good === "down" ? delta.rate! > 0 : delta.rate! < 0);
  const body = (
    <>
      <span className="pm-stat__label">
        {ic && (
          <span className={cx("pm-stat__icon", `is-${ic.tone}`)} aria-hidden="true">
            <Icon name={ic.name} size={16} />
          </span>
        )}
        {label}
      </span>
      <span className={cx("pm-stat__value", text ? "pm-stat__value--text" : "num")}>
        {prefix && <span className="pm-stat__unit">{prefix}</span>}
        {value}
        {suffix && <span className="pm-stat__unit pm-stat__unit--after">{suffix}</span>}
      </span>
      {(showDelta || foot) && (
        <span className="pm-stat__foot">
          {showDelta && (
            <span className="pm-stat__deltarow">
              <span className={cx("pm-stat__delta num", good && "is-good", bad && "is-bad")}>
                {formatRate(delta.rate!)}
              </span>
              {delta.label}
            </span>
          )}
          {foot && <span>{foot}</span>}
        </span>
      )}
    </>
  );
  if (href) {
    return (
      <Link href={href} className="pm-stat pm-stat--link">
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="pm-stat pm-stat--link pm-stat--button">
        {body}
      </button>
    );
  }
  return <div className="pm-stat">{body}</div>;
}

/** 요약 띠 — 테두리 있는 패널 하나를 세로선으로 나눈다 (Cloudbeds 대시보드 위 '오늘 활동' 띠) */
export function StatRow({
  children,
  cols = 4,
  label,
  slim,
}: {
  children: ReactNode;
  cols?: 2 | 3 | 4;
  label?: string;
  /** 얇은 띠 — 할 일 목록 아래에 깔리는 보조 숫자 (전체 현황) */
  slim?: boolean;
}) {
  return (
    <section className={cx("pm-stats", `pm-stats--${cols}`, slim && "pm-stats--slim")} aria-label={label ?? "요약"}>
      {children}
    </section>
  );
}
