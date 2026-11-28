#!/usr/bin/env node
/**
 * 화면 스크린샷 + 기계 검사 (매뉴얼 증명용)
 * 사용: node playbooks/tools/shoot.mjs --base http://localhost:3000 --out playbooks/design-polish/proof --label before /app/overview /app/ledger
 * 크기: 390(휴대폰) · 1280(PC). 결과: <out>/<화면>-<label>-<폭>.png 와 <out>/report-<label>.json
 * 기록: 가로 넘침(scrollWidth), 44px 미만 터치 대상, 콘솔 오류, 화면에 새어 나온 NaN·undefined, "…" 로 잘린 숫자, 두 줄로 꺾인 짧은 버튼·탭 글자
 * 크롬 위치: CHROME_PATH → 맥 기본 → /usr/bin/google-chrome
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  if (i < 0) return d;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const base = opt("base", "http://localhost:3000");
const out = opt("out", "proof");
const label = opt("label", "now");
const widths = opt("widths", "390,1280").split(",").map(Number);
/** --cookie 이름=값 (예: uv_lang=en) — 모든 화면에 붙인다 */
const cookie = opt("cookie", "");
const paths = args.length ? args : ["/"];
const chromePath =
  process.env.CHROME_PATH ||
  ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(
    existsSync,
  );

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: chromePath, args: ["--no-sandbox"] });
const report = [];
for (const p of paths) {
  for (const w of widths) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: w < 500 ? 844 : 900 },
      deviceScaleFactor: w < 500 ? 2 : 1,
      locale: "ko-KR",
    });
    if (cookie) {
      const [name, ...rest] = cookie.split("=");
      await ctx.addCookies([{ name, value: rest.join("="), url: base }]);
    }
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    let status = 0;
    try {
      const res = await page.goto(base + p, { waitUntil: "networkidle", timeout: 45000 });
      status = res?.status() ?? 0;
    } catch (e) {
      errors.push("열기 실패: " + String(e).slice(0, 120));
    }
    await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const small = [];
      for (const el of document.querySelectorAll(
        "a[href],button,[role=button],input:not([type=hidden]),select,textarea,summary",
      )) {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        if (el.tagName === "A" && cs.display === "inline" && el.closest("p,li,td,label")) continue; // 문장 속 링크는 예외 (WCAG 2.5.8 inline)
        let r = el.getBoundingClientRect();
        // 입력칸이 테두리 있는 상자 안에 들어 있으면 상자 크기가 터치 대상
        if (/INPUT|SELECT|TEXTAREA/.test(el.tagName) && el.parentElement) {
          const pr = el.parentElement.getBoundingClientRect();
          if (pr.height > r.height && pr.width - r.width < 120) r = pr;
        }
        if (!r.width || !r.height) continue;
        if (el.tagName === "INPUT" && /checkbox|radio/.test(el.type)) continue; // 라벨이 터치 대상
        if (r.height < 44 && r.width < 44 ? true : r.height < 44 && !el.closest("nav,table")) {
          small.push(
            `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || el.name || "").trim().slice(0, 24)}" ${Math.round(r.width)}×${Math.round(r.height)}`,
          );
        }
      }
      // 화면에 새어 나온 프로그램 값 (계산 실패·빈 값)
      const leak = (document.body.innerText.match(/\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date/g) || []).slice(
        0,
        3,
      );
      // 숫자가 "…" 로 잘린 칸 (금액·개수는 잘리면 안 된다)
      const clipped = [];
      for (const el of document.querySelectorAll("body *")) {
        if (el.children.length > 3) continue;
        const cs = getComputedStyle(el);
        if (cs.textOverflow !== "ellipsis" || el.scrollWidth <= el.clientWidth + 1) continue;
        const t = (el.textContent || "").trim();
        // 숫자 위주인 칸만 (금액·개수). 메모처럼 글자 속에 숫자가 섞인 것은 제외
        const digits = (t.match(/\d/g) || []).length;
        if (t.length < 40 && digits / Math.max(1, t.replace(/\s/g, "").length) >= 0.4) clipped.push(t.slice(0, 24));
      }
      // 짧은 버튼·탭 글자가 두 줄로 꺾인 것 ("낮은\n별점") — 넘기는 줄 안에서 버튼이 줄어들 때 생긴다
      const wrapped = [];
      for (const el of document.querySelectorAll('button, [role="tab"], a')) {
        // 아이콘이 섞이면 위치가 달라지므로 글자 조각(텍스트 노드) 하나씩 본다
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const t = (n.textContent || "").trim();
          if (!t || t.length > 12 || !t.includes(" ")) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
          if (tops.size > 1) wrapped.push(t);
        }
      }
      return {
        scrollWidth: document.documentElement.scrollWidth,
        small,
        leak,
        clipped: clipped.slice(0, 5),
        wrapped: wrapped.slice(0, 5),
      };
    });
    const name = (p === "/" ? "home" : p.replace(/^\//, "").replace(/[/?=&]/g, "_")) + `-${label}-${w}.png`;
    await page.screenshot({ path: join(out, name), fullPage: true });
    report.push({
      path: p,
      width: w,
      status,
      overflow: m.scrollWidth > w,
      scrollWidth: m.scrollWidth,
      smallTargets: w < 500 ? m.small : [],
      leak: m.leak,
      clipped: m.clipped,
      wrapped: m.wrapped,
      consoleErrors: errors,
      shot: name,
    });
    await ctx.close();
  }
}
await browser.close();
writeFileSync(join(out, `report-${label}.json`), JSON.stringify(report, null, 2));
let bad = 0;
for (const r of report) {
  const issues = [];
  if (r.status >= 400 || r.status === 0) issues.push(`상태 ${r.status}`);
  if (r.overflow) issues.push(`가로 넘침 ${r.scrollWidth}px`);
  if (r.smallTargets.length) issues.push(`44px 미만 ${r.smallTargets.length}개`);
  if (r.consoleErrors.length) issues.push(`콘솔 오류 ${r.consoleErrors.length}건`);
  if (r.leak?.length) issues.push(`화면에 ${r.leak.join("·")}`);
  if (r.clipped?.length) issues.push(`숫자 잘림 ${r.clipped.join(" / ")}`);
  if (r.wrapped?.length) issues.push(`글자 꺾임 ${r.wrapped.join(" / ")}`);
  if (issues.length) bad++;
  console.log(`${issues.length ? "실패" : "통과"}  ${r.path} @${r.width}  ${issues.join(" · ")}`);
}
process.exit(bad ? 1 : 0);
