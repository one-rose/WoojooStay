import { NextResponse, type NextRequest } from "next/server";
import { isLiveApi } from "@/infrastructure";
import { readSession, serverApi } from "../../_lib/session";
import { siteOrigin } from "@/app/site-origin";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 대량이체 파일 받기 — /app/expenses/transfer-file?vendorIds=a,b
 * 로그인 쿠키의 토큰으로 API 를 대신 불러 CSV 만 돌려준다 (토큰은 서버에만). 계좌번호가 들어 있어 사장님만 받는다(API 가 확인).
 */
export async function GET(req: NextRequest) {
  const ids = (req.nextUrl.searchParams.get("vendorIds") ?? "").split(",").filter((s) => ID.test(s));
  if (!isLiveApi || ids.length === 0 || ids.length > 100)
    return new NextResponse("받을 거래처를 골라 주세요.", { status: 400 });
  const s = await readSession();
  const here = `/app/expenses/transfer-file?vendorIds=${ids.join(",")}`;
  if (!s.accessToken) {
    const to = s.refreshToken ? `/app/session/refresh?next=${encodeURIComponent(here)}` : "/app/login";
    return NextResponse.redirect(new URL(to, siteOrigin(req)), 303);
  }
  if (!s.propertyId) return new NextResponse("업장을 먼저 골라 주세요.", { status: 400 });
  let res: Response;
  try {
    res = await (await serverApi(s.accessToken)).transferFile(s.propertyId, ids);
  } catch {
    return new NextResponse("서버와 연결하지 못했어요. 잠시 후 다시 시도해 주세요.", { status: 502 });
  }
  if (res.status === 401)
    return NextResponse.redirect(
      new URL(`/app/session/refresh?next=${encodeURIComponent(here)}&stale=1`, siteOrigin(req)),
      303,
    );
  if (!res.ok || !res.body) {
    const text = res.status === 403 ? "대량이체 파일은 사장님만 받을 수 있어요." : "파일을 만들지 못했어요.";
    return new NextResponse(text, {
      status: res.status === 403 ? 403 : 400,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return new NextResponse(res.body, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": res.headers.get("content-disposition") ?? "attachment",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
