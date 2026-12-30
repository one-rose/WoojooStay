import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ApiAuthError, pmsApi } from "@/infrastructure";
import { ADMIN_COOKIE, requireAdminToken } from "./session";

/**
 * 백오피스 화면 데이터 — 운영자 토큰으로 API 를 부른다.
 * 체험 모드(실서버 아님)면 null: 화면은 대시보드로 돌려보낸다.
 * 토큰이 만료되면 쿠키를 지우고 로그인으로.
 */
export async function adminLoad<T>(fn: (api: ReturnType<typeof pmsApi>) => Promise<T>): Promise<T | null> {
  await connection();
  const token = await requireAdminToken();
  if (!token) return null;
  try {
    return await fn(pmsApi(token));
  } catch (e) {
    if (e instanceof ApiAuthError) {
      (await cookies()).delete(ADMIN_COOKIE);
      redirect("/admin/login");
    }
    throw e;
  }
}

/** 체험 모드에서 백오피스 하위 화면에 오면 대시보드로 */
export function demoOnly(): never {
  redirect("/admin");
}
