import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { isLiveApi, pmsApi } from "@/infrastructure";
import { LoginScreen } from "@/ui/pms";
import { linkSocialAction, loginAction, resetPasswordAction, sendCodeAction, signupAction } from "../../_lib/actions";

export const metadata: Metadata = { title: "로그인" };

/** 체험 모드 — 아무 번호로나 들어가지만, 누구 화면을 볼지 바로 고를 수 있게 */
const demoNotice = (
  <>
    <strong>체험 모드예요</strong>
    아무 번호로나 로그인하면 업장 10곳을 운영하는 사장님 화면으로 들어가요.
    <span className="au-demo-links">
      <Link href="/app/overview">사장님 화면</Link>
      <Link href="/app/me">직원 화면</Link>
      <Link href="/admin">운영자 화면</Link>
    </span>
  </>
);

/** 켜진 소셜 로그인 — API 서버에 키가 있는 것만, 못 받아 오면 버튼 없이 */
async function providers(): Promise<string[]> {
  if (!isLiveApi) return [];
  try {
    const list = await pmsApi().socialProviders();
    return ["kakao", "google", "naver"].filter((p) => list.includes(p));
  } catch {
    return [];
  }
}

type Search = Promise<{ social?: string; nick?: string }>;

export default function LoginPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="pm-loading" aria-busy="true" aria-label="불러오는 중" />}>
      <LoginBody searchParams={searchParams} />
    </Suspense>
  );
}

/** 소셜 키·주소는 요청 때 읽는다 */
async function LoginBody({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const link = sp.social === "link";
  const failNotice = sp.social === "fail" && (
    <>
      <strong>간편 로그인을 마치지 못했어요</strong>
      잠시 후 다시 눌러 주세요. 계속 안 되면 휴대폰 번호로 로그인해 주세요.
    </>
  );
  return (
    <LoginScreen
      notice={isLiveApi ? failNotice || undefined : demoNotice}
      initialMode={link ? "link" : "login"}
      linkName={link ? sp.nick?.slice(0, 30) : undefined}
      social={await providers()}
      actions={
        isLiveApi
          ? {
              sendCode: sendCodeAction,
              signup: signupAction,
              login: loginAction,
              resetPassword: resetPasswordAction,
              linkSocial: linkSocialAction,
            }
          : undefined
      }
    />
  );
}
