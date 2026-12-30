"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AdminData } from "@/core";
import { cx } from "@/shared";
import { Logo } from "@/ui/brand";
import { DemoBar, Icon, type IconName } from "../../components";
import "../../shell/app-shell.css";
import "./admin.css";
import "./admin-office.css";

const DRAWER_QUERY = "(max-width: 1100px)";
function useDrawerMode() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DRAWER_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(DRAWER_QUERY).matches,
    () => false,
  );
}

type Item = { href: string; label: string; icon: IconName; count?: "support" | "errors" };
const GROUPS: { label: string; items: Item[] }[] = [
  { label: "한눈에", items: [{ href: "/admin", label: "대시보드", icon: "home" }] },
  {
    label: "고객",
    items: [
      { href: "/admin/properties", label: "업장", icon: "door" },
      { href: "/admin/users", label: "회원", icon: "staff" },
      { href: "/admin/billing", label: "구독·결제", icon: "settle" },
    ],
  },
  {
    label: "운영",
    items: [
      { href: "/admin/support", label: "고객 지원", icon: "inbox", count: "support" },
      { href: "/admin/notices", label: "공지 보내기", icon: "bell" },
      { href: "/admin/sms", label: "문자 발송", icon: "phone" },
      { href: "/admin/pilot", label: "실증 KPI", icon: "compare" },
    ],
  },
  {
    label: "관리",
    items: [
      { href: "/admin/operators", label: "운영자", icon: "shield" },
      { href: "/admin/audit", label: "활동 기록", icon: "history" },
      { href: "/admin/errors", label: "서버 오류", icon: "alert", count: "errors" },
    ],
  },
];

/**
 * 운영자 화면 틀 — 사장님 앱과 같은 왼쪽 메뉴 모양(흰 사이드바), 메뉴만 운영팀용.
 * 체험 모드(me 없음)에서는 메뉴 없이 대시보드 한 장만.
 */
export function AdminShell({
  me,
  logoutPath,
  support = 0,
  errors = 0,
  children,
}: {
  me?: AdminData["me"];
  logoutPath?: string;
  /** 고객 지원 메뉴 옆 숫자 — 연동 오류 + 새 문의 */
  support?: number;
  /** 서버 오류 메뉴 옆 숫자 — 해결 안 된 오류 묶음 */
  errors?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const drawer = useDrawerMode();
  const [open, setOpen] = useState(false);

  if (!logoutPath || !me) {
    return (
      <div className="ad-shell">
        <DemoBar current="/admin" />
        <header className="ad-top">
          <Link href="/admin" className="ad-top__brand">
            <Logo tone="footer" className="ad-top__logo" />
            <span className="ad-top__tag">운영팀 전용</span>
          </Link>
          <span className="ad-top__demo">예시 데이터</span>
        </header>
        <main className="ad-main">{children}</main>
      </div>
    );
  }

  const active = (href: string) => (href === "/admin" ? pathname === href : pathname.startsWith(href));

  return (
    <div className="pm-shell ad-office">
      <aside
        className={cx("pm-nav", open && "is-open")}
        id="ad-nav"
        aria-label="운영자 메뉴"
        inert={drawer && !open ? true : undefined}
      >
        <div className="pm-nav__brand">
          <Link href="/admin" onClick={() => setOpen(false)}>
            <Logo className="pm-nav__logo" />
          </Link>
          <button type="button" className="pm-nav__close" onClick={() => setOpen(false)} aria-label="메뉴 닫기">
            <Icon name="close" />
          </button>
        </div>
        <div className="pm-property">
          <strong>운영팀 백오피스</strong>
          <small>
            {me.name}, {me.role === "SUPER" ? "최고 관리자" : "운영자"}
          </small>
        </div>

        <nav className="pm-nav__groups">
          {GROUPS.map((g) => (
            <div key={g.label} className="pm-nav__group">
              <p className="pm-nav__group-label">{g.label}</p>
              <ul>
                {g.items.map((item) => {
                  const on = active(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cx("pm-nav__item", on && "is-active")}
                        aria-current={on ? "page" : undefined}
                        onClick={() => setOpen(false)}
                      >
                        <Icon name={item.icon} size={18} className="pm-nav__icon" />
                        <span className="pm-nav__label">{item.label}</span>
                        {item.count === "support" && support > 0 && (
                          <span className="pm-nav__count num">{support}</span>
                        )}
                        {item.count === "errors" && errors > 0 && <span className="pm-nav__count num">{errors}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <ul className="pm-nav__foot">
          <li>
            <form action={logoutPath} method="post">
              <button type="submit" className="pm-nav__item pm-nav__out">
                <Icon name="logout" size={18} className="pm-nav__icon" />
                <span className="pm-nav__label">로그아웃</span>
              </button>
            </form>
          </li>
        </ul>
      </aside>
      {open && <div className="pm-scrim" onClick={() => setOpen(false)} aria-hidden />}

      <div className="pm-main">
        <header className="pm-top">
          <button
            type="button"
            className="pm-top__menu"
            onClick={() => setOpen(true)}
            aria-label="메뉴 열기"
            aria-expanded={open}
            aria-controls="ad-nav"
          >
            <Icon name="menu" />
          </button>
          <Link href="/admin" className="pm-top__logo">
            <Logo className="pm-top__logo-svg" />
          </Link>
          <span className="ad-officetop__tag">운영팀</span>
          <div className="pm-top__spacer" />
          <span className="ad-officetop__me">
            <span className="ad-officetop__av" aria-hidden>
              {me.name.slice(0, 1)}
            </span>
            <span className="ad-officetop__name">{me.name}</span>
          </span>
        </header>
        <main className="pm-content">{children}</main>
      </div>
    </div>
  );
}
