"use client";

import type { SiteHeaderContent } from "@/core";
import { LOGOUT_TO_HOME, useSignedIn } from "./use-signed-in";

/**
 * 휴대폰·태블릿(1100px 이하) 상단 메뉴 — 가로 메뉴가 숨는 폭에서 ☰ 버튼으로 연다.
 * <details> 라서 JS 없이도 열리고, 메뉴를 누르면 닫는다.
 */
export function MobileMenu({ content }: { content: SiteHeaderContent }) {
  const signedIn = useSignedIn();
  const close = (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.closest("details")?.removeAttribute("open");
  };
  return (
    <details className="header__menu">
      <summary className="header__menu-btn" aria-label={content.navLabel}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </summary>
      <nav className="header__menu-panel" aria-label={content.navLabel}>
        {content.nav.map((link) => (
          <a key={link.href} href={link.href} onClick={close}>
            {link.label}
          </a>
        ))}
        {signedIn ? (
          <>
            <form action={LOGOUT_TO_HOME} method="post">
              <button type="submit" className="header__menu-app">
                {content.signedIn.logout}
              </button>
            </form>
            <a href={content.signedIn.app.href} className="header__menu-cta" onClick={close}>
              {content.signedIn.app.label}
            </a>
          </>
        ) : (
          <>
            <a href={content.app.href} className="header__menu-app" onClick={close}>
              {content.app.label}
            </a>
            <a href={content.cta.href} className="header__menu-cta" onClick={close}>
              {content.cta.label}
            </a>
          </>
        )}
      </nav>
    </details>
  );
}
