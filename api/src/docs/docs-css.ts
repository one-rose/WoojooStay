/** Swagger 화면 꾸밈 — 기본 화면 위에 덮어쓴다 */
export const DOCS_CSS = `
:root {
  --ink: oklch(0.22 0.02 260);
  --ink-2: oklch(0.42 0.02 260);
  --muted: oklch(0.58 0.015 260);
  --line: rgb(0 0 0 / 0.08);
  --line-strong: rgb(0 0 0 / 0.12);
  --canvas: oklch(0.985 0.003 260);
  --surface: #fff;
  --get: oklch(0.55 0.13 250);
  --post: oklch(0.56 0.13 155);
  --put: oklch(0.6 0.13 70);
  --patch: oklch(0.58 0.12 300);
  --delete: oklch(0.56 0.17 25);
}
body { background: var(--canvas); }
.swagger-ui, .swagger-ui .info .title, .swagger-ui .opblock-tag, .swagger-ui .opblock .opblock-summary-description,
.swagger-ui .btn, .swagger-ui input, .swagger-ui select, .swagger-ui textarea, .swagger-ui table,
.swagger-ui .markdown p, .swagger-ui .renderedMarkdown p, .swagger-ui .tab li, .swagger-ui .response-col_status,
.swagger-ui .parameter__name, .swagger-ui .model-title, .swagger-ui label {
  font-family: Pretendard, -apple-system, system-ui, sans-serif;
  letter-spacing: -0.01em;
}
.swagger-ui { color: var(--ink); }
.swagger-ui .topbar { display: none; }
.swagger-ui .wrapper { max-width: 1040px; padding: 0 24px; }

/* 머리 */
.swagger-ui .info { margin: 48px 0 20px; }
.swagger-ui .info .title { font-size: 28px; font-weight: 800; color: var(--ink); }
.swagger-ui .info .title small { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line-strong); color: var(--ink-2); border-radius: 999px; padding: 2px 8px; top: -8px; }
.swagger-ui .info .title small pre { color: var(--ink-2); font-size: 11px; }
.swagger-ui .info .title small.version-stamp { display: none; }
.swagger-ui .info .description p, .swagger-ui .info .description { font-size: 14px; color: var(--ink-2); margin: 0; }
.swagger-ui .info .description code { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); color: var(--ink); border-radius: 6px; padding: 1px 6px; font-weight: 600; }
.swagger-ui .info hgroup.main a, .swagger-ui .info .link { display: none; }
.swagger-ui .scheme-container { background: transparent; box-shadow: none; padding: 0 0 8px; margin: 0; }
.swagger-ui .scheme-container .schemes { justify-content: flex-end; }
.swagger-ui .btn.authorize { border: 0; box-shadow: inset 0 0 0 1px var(--line-strong); background: var(--surface); color: var(--ink); border-radius: 10px; padding: 8px 14px; font-weight: 700; }
.swagger-ui .btn.authorize svg { fill: var(--ink-2); }

/* 검색 */
.swagger-ui .filter-container { margin: 0 0 8px; }
.swagger-ui .filter-container .filter { padding: 0 24px; width: 100%; max-width: 1040px; margin: 0 auto; box-sizing: border-box; }
.swagger-ui .filter-container .filter .operation-filter-input { display: block; width: 100%; max-width: none; min-width: 0; box-sizing: border-box; }
.swagger-ui .filter-container .operation-filter-input {
  border: 0; box-shadow: inset 0 0 0 1px var(--line-strong); border-radius: 12px; padding: 12px 14px; margin: 0;
  font-size: 15px; background: var(--surface);
}
.swagger-ui .filter-container .operation-filter-input:focus { outline: 2px solid oklch(0.55 0.13 250 / 0.35); }

/* 묶음 제목 */
.uz-group {
  margin: 36px 0 8px; font: 700 12.5px/1 Pretendard, system-ui, sans-serif; letter-spacing: 0.02em;
  color: var(--muted); text-transform: uppercase;
}

/* 분류 */
.swagger-ui .opblock-tag-section { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); border-radius: 14px; margin-bottom: 8px; overflow: hidden; }
.swagger-ui .opblock-tag { justify-content: space-between; border: 0; margin: 0; padding: 14px 18px; font-size: 16px; font-weight: 700; color: var(--ink); }
.swagger-ui .opblock-tag:hover { background: oklch(0.97 0.004 260); }
.swagger-ui .opblock-tag small { display: none; }
.swagger-ui .opblock-tag > a { flex: 1; }
.swagger-ui .opblock-tag .expand-operation { margin-left: auto; }
.swagger-ui .opblock-tag svg { fill: var(--muted); width: 16px; height: 16px; }
.swagger-ui .opblock-tag-section.is-open .opblock-tag { border-bottom: 1px solid var(--line); }
.swagger-ui .opblock-tag-section > div { padding: 6px 8px 8px; }

/* API 한 줄 */
.swagger-ui .opblock, .swagger-ui .opblock.opblock-get, .swagger-ui .opblock.opblock-post, .swagger-ui .opblock.opblock-put,
.swagger-ui .opblock.opblock-patch, .swagger-ui .opblock.opblock-delete {
  border: 0; box-shadow: none; background: transparent; border-radius: 10px; margin: 2px 0;
}
.swagger-ui .opblock .opblock-summary, .swagger-ui .opblock.opblock-get .opblock-summary, .swagger-ui .opblock.opblock-post .opblock-summary,
.swagger-ui .opblock.opblock-put .opblock-summary, .swagger-ui .opblock.opblock-patch .opblock-summary, .swagger-ui .opblock.opblock-delete .opblock-summary {
  border: 0;
}
.swagger-ui .opblock .opblock-summary { border: 0; padding: 8px 10px; border-radius: 10px; }
.swagger-ui .opblock .opblock-summary:hover { background: oklch(0.97 0.004 260); }
.swagger-ui .opblock.is-open, .swagger-ui .opblock.opblock-get.is-open, .swagger-ui .opblock.opblock-post.is-open, .swagger-ui .opblock.opblock-put.is-open,
.swagger-ui .opblock.opblock-patch.is-open, .swagger-ui .opblock.opblock-delete.is-open {
  background: oklch(0.975 0.004 260); box-shadow: inset 0 0 0 1px var(--line);
}
.swagger-ui .opblock .opblock-summary-method { box-shadow: none;
  min-width: 58px; padding: 4px 0; border-radius: 6px; font: 700 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
  text-shadow: none; background: transparent;
}
.swagger-ui .opblock.opblock-get .opblock-summary-method { color: var(--get); background: oklch(0.55 0.13 250 / 0.1); }
.swagger-ui .opblock.opblock-post .opblock-summary-method { color: var(--post); background: oklch(0.56 0.13 155 / 0.1); }
.swagger-ui .opblock.opblock-put .opblock-summary-method { color: var(--put); background: oklch(0.6 0.13 70 / 0.12); }
.swagger-ui .opblock.opblock-patch .opblock-summary-method { color: var(--patch); background: oklch(0.58 0.12 300 / 0.1); }
.swagger-ui .opblock.opblock-delete .opblock-summary-method { color: var(--delete); background: oklch(0.56 0.17 25 / 0.1); }
.swagger-ui .opblock .opblock-summary-path, .swagger-ui .opblock .opblock-summary-path__deprecated { padding-left: 6px;
  font: 600 13px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--ink); max-width: none;
}
.swagger-ui .opblock .opblock-summary-path a { color: inherit; }
.swagger-ui .opblock .opblock-summary-description { font-size: 13.5px; color: var(--ink-2); }
.swagger-ui .opblock-summary-control:focus { outline: none; }
.swagger-ui .authorization__btn svg, .swagger-ui .opblock-summary .view-line-link { opacity: 0.4; }
.swagger-ui .opblock .opblock-section-header { background: transparent; box-shadow: none; border-top: 1px solid var(--line); }
.swagger-ui .opblock .opblock-section-header h4 { font-size: 13px; font-weight: 700; color: var(--ink); }
.swagger-ui .opblock-body pre.microlight, .swagger-ui .highlight-code > .microlight { border-radius: 10px; font-size: 12.5px; }
.swagger-ui .btn { border-radius: 8px; box-shadow: none; border: 1px solid var(--line-strong); font-weight: 600; }
.swagger-ui .btn.execute { background: var(--ink); border-color: var(--ink); }
.swagger-ui .opblock .opblock-body select, .swagger-ui .parameters-col_description input { border-radius: 8px; border: 1px solid var(--line-strong); }
.swagger-ui .models { display: none; }
.swagger-ui .dialog-ux .modal-ux { border-radius: 16px; border: 0; box-shadow: 0 20px 60px rgb(0 0 0 / 0.18); }

@media (max-width: 640px) {
  .swagger-ui .wrapper { padding: 0 14px; }
  .swagger-ui .filter-container .filter { padding: 0 14px; }
  .swagger-ui .opblock .opblock-summary { flex-wrap: wrap; }
  .swagger-ui .opblock .opblock-summary-description { flex-basis: 100%; padding: 2px 0 0 68px; }
}
/* 펼쳤을 때 머리줄 색 · 취소 버튼 */
.swagger-ui .opblock.opblock-get .tab-header .tab-item.active h4 span:after,
.swagger-ui .opblock .tab-header .tab-item.active h4 span:after { background: var(--ink); }
.swagger-ui .btn.cancel { border-color: var(--line-strong); color: var(--ink-2); }
.swagger-ui .opblock-description-wrapper p { font-size: 13.5px; color: var(--ink-2); }
`;
