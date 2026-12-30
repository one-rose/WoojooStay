import Link from "next/link";
import type { LegalBlock, LegalDoc } from "@/core";
import { Logo } from "../brand";
import "./legal.css";

/** 이용약관 · 개인정보 처리방침 — 읽기 쉬운 한 단 문서 (목차 + 본문) */
export function LegalDocView({ doc, other }: { doc: LegalDoc; other: { href: string; label: string } }) {
  return (
    <div className="lg-doc">
      <header className="lg-doc__top">
        <Link href="/" aria-label="우주스테이 소개로">
          <Logo className="lg-doc__logo" />
        </Link>
        <Link href={other.href} className="lg-doc__other">
          {other.label}
        </Link>
      </header>
      <main className="lg-doc__main">
        <h1>{doc.title}</h1>
        <p className="lg-doc__meta">시행일 {doc.effective}</p>
        {doc.draft && (
          <p className="lg-doc__draft" role="note">
            정식 게시 전 초안이에요. [대괄호] 부분은 회사 정보가 정해지면 채워져요.
          </p>
        )}
        <p className="lg-doc__summary">{doc.summary}</p>
        <nav className="lg-doc__toc" aria-label="목차">
          <ol>
            {doc.sections.map((s, i) => (
              <li key={s.heading}>
                <a href={`#s${i + 1}`}>{s.heading}</a>
              </li>
            ))}
          </ol>
        </nav>
        {doc.sections.map((s, i) => (
          <section key={s.heading} id={`s${i + 1}`} className="lg-doc__sec">
            <h2>{s.heading}</h2>
            {s.blocks.map((b, j) => (
              <Block key={j} b={b} />
            ))}
          </section>
        ))}
      </main>
    </div>
  );
}

function Block({ b }: { b: LegalBlock }) {
  if (typeof b === "string") return <p>{b}</p>;
  if ("list" in b)
    return (
      <ul>
        {b.list.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    );
  const [head, ...rows] = b.table;
  return (
    <div className="lg-doc__table" role="region" aria-label="표" tabIndex={0}>
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.join("|")}>
              {r.map((c, k) =>
                k === 0 ? (
                  <th key={k} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={k}>{c}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
