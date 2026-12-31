import Link from "next/link";
import { cx } from "@/shared";
import { Logo } from "./Logo";
import { VALLEY_WORD } from "./logo-paths";
import "./brand.css";

/** 우주밸리(숙박업 창업·인수 분석) 주소 — 배포 주소가 바뀌면 NEXT_PUBLIC_VALLEY_URL 로 */
export const VALLEY_URL = process.env.NEXT_PUBLIC_VALLEY_URL || "https://valley.woojoofintech.com";

/**
 * 로고 겸 서비스 전환 — WOOJOO STAY | VALLEY.
 * 지금 서비스(STAY)는 로고 그대로, 옆의 VALLEY 는 작고 흐리게(STAY 와 같은 글꼴) 두고 누르면 우주밸리로 넘어간다.
 * 우주밸리 쪽은 같은 모양으로 WOOJOO VALLEY | STAY. 둘 다 누르는 곳이 따로라 손가락으로 누르기 쉽다.
 */
export function BrandSwitch({
  home,
  homeLabel = "우주스테이 홈",
  valley = VALLEY_URL,
  className,
  logoClassName,
}: {
  home: string;
  homeLabel?: string;
  valley?: string;
  className?: string;
  /** 로고 높이를 맞추는 클래스 (두 그림에 같이 붙는다) */
  logoClassName?: string;
}) {
  return (
    <span className={cx("brand-sw", className)}>
      <Link href={home} aria-label={homeLabel} className="brand-sw__home">
        <Logo className={logoClassName} />
      </Link>
      <a href={valley} aria-label="우주밸리로 가기 (WOOJOO VALLEY)" className="brand-sw__to">
        <svg className={cx("logo", logoClassName)} viewBox="0 0 142.4 44" aria-hidden="true">
          <path d="M 10 14.84 L 10 41.19" className="brand-sw__bar" />
          <g className="brand-sw__word" transform="translate(22 12.357) scale(0.7)">
            {VALLEY_WORD.paths.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
        </svg>
      </a>
    </span>
  );
}
