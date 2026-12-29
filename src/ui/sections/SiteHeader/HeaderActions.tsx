"use client";

import type { SiteHeaderContent } from "@/core";
import { Button } from "../../components";
import { LOGOUT_TO_HOME, useSignedIn } from "./use-signed-in";

/** 머리글 오른쪽 버튼 두 개 — 로그인 전: 로그인 · 도입 문의 / 로그인 뒤: 로그아웃 · 관리 화면으로 */
export function HeaderActions({ content }: { content: SiteHeaderContent }) {
  const signedIn = useSignedIn();
  if (!signedIn)
    return (
      <>
        <Button href={content.app.href} size="sm" variant="ghost" className="header__app">
          {content.app.label}
        </Button>
        <Button href={content.cta.href} size="sm">
          {content.cta.label}
        </Button>
      </>
    );
  return (
    <>
      <form action={LOGOUT_TO_HOME} method="post" className="header__out">
        <button type="submit" className="btn btn--ghost btn--sm header__app">
          {content.signedIn.logout}
        </button>
      </form>
      <Button href={content.signedIn.app.href} size="sm">
        {content.signedIn.app.label}
      </Button>
    </>
  );
}
