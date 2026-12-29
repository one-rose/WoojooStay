"use client";

import { useEffect, useState } from "react";

let asked: Promise<boolean> | null = null;

/** 소개 화면에서 로그인했는지 — 머리글 · 휴대폰 메뉴가 같이 쓰도록 한 번만 묻는다. 묻는 동안은 false(로그인 전 모양) */
export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    asked ??= fetch("/app/session/state", { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : { signedIn: false }))
      .then((d: { signedIn?: boolean }) => Boolean(d.signedIn))
      .catch(() => false);
    let alive = true;
    void asked.then((v) => alive && setSignedIn(v));
    return () => {
      alive = false;
    };
  }, []);
  return signedIn;
}

/** 소개 화면으로 돌아오는 로그아웃 (POST) */
export const LOGOUT_TO_HOME = "/app/session/logout?home=1";
