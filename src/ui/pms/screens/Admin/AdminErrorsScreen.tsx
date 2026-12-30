"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AdminErrorActions, AdminErrorIssue } from "@/core";
import { formatNumber } from "@/shared";
import { Badge, Card, PageHead } from "../../components";
import { AxButton } from "../../components/Astryx";
import "./admin-office.css";

/** 서버 오류 — 같은 곳에서 같은 오류는 한 줄로 묶어 횟수를 센다. 고친 뒤 '해결'을 누르면 다시 날 때만 올라온다 */
export function AdminErrorsScreen({
  items,
  all,
  actions,
}: {
  items: readonly AdminErrorIssue[];
  all: boolean;
  actions: AdminErrorActions;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const resolve = (e: AdminErrorIssue) =>
    start(async () => {
      const r = await actions.resolve(e.id);
      setNote(r.ok ? "해결로 표시했어요. 같은 오류가 다시 나면 여기에 다시 올라와요." : r.message);
      router.refresh();
    });

  return (
    <div className="ao">
      <PageHead
        title="서버 오류"
        desc="서버에서 처리하지 못한 요청이에요. 같은 오류는 한 줄로 모아 횟수만 늘려요. 요청 내용(개인정보)은 남기지 않아요."
      />
      <div className="ao-chips" role="group" aria-label="보기">
        <Link href="/admin/errors" className={!all ? "ao-chip is-on" : "ao-chip"}>
          해결 안 됨
        </Link>
        <Link href="/admin/errors?all=true" className={all ? "ao-chip is-on" : "ao-chip"}>
          모두
        </Link>
      </div>
      {note && (
        <p className="ad-note" role="status">
          {note}
        </p>
      )}
      <Card flush>
        {items.length === 0 ? (
          <p className="ao-empty ao-pad">
            {all ? "남은 오류 기록이 없어요." : "해결 안 된 오류가 없어요. 문제없이 돌아가고 있어요."}
          </p>
        ) : (
          <ul className="ao-errs">
            {items.map((e) => (
              <li key={e.id} className={e.resolved ? "is-resolved" : undefined}>
                <div className="ao-errs__main">
                  <p className="ao-errs__msg">
                    <strong>{e.name}</strong> {e.message}
                  </p>
                  <p className="ao-errs__where num">
                    {e.method} {e.path}
                  </p>
                  <p className="ao-errs__meta">
                    <span className="num">{formatNumber(e.count)}번</span>, 처음 {e.firstAt.slice(5)}, 마지막{" "}
                    {e.lastAt.slice(5)}
                  </p>
                  {e.stack && (
                    <button type="button" className="ao-link" onClick={() => setOpen(open === e.id ? null : e.id)}>
                      {open === e.id ? "자세히 접기" : "자세히 보기 (개발자용)"}
                    </button>
                  )}
                  {open === e.id && e.stack && <pre className="ao-errs__stack">{e.stack}</pre>}
                </div>
                <div className="ao-errs__act">
                  {e.resolved ? (
                    <Badge tone="neutral">해결함</Badge>
                  ) : (
                    <AxButton size="sm" variant="ghost" disabled={pending} onClick={() => resolve(e)}>
                      해결
                    </AxButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
