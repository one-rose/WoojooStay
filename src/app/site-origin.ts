/**
 * 이 화면의 바깥 주소 — 서버 안에서는 req.url 이 http://0.0.0.0:3000 이라 그대로 쓰면 그 주소로 보내진다.
 * SITE_ORIGIN(실행 때) → NEXT_PUBLIC_SITE_URL(빌드 때) → 프록시가 넘긴 Host → req.url 순서로 정한다.
 */
export function siteOrigin(req: Request): string {
  const env = (process.env.SITE_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  if (env) return env;
  const h = req.headers;
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  if (host && !host.startsWith("0.0.0.0")) {
    const proto = (h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
    return `${proto}://${host}`;
  }
  return new URL(req.url).origin;
}
