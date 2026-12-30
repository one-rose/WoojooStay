"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { AccountActions, MyAccount } from "@/core";
import { Card, Switch } from "../../components";
import { AxButton } from "../../components/Astryx";
import { WithdrawDialog } from "./WithdrawDialog";
import "./account.css";

const phoneText = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");

/** 설정 > 내 계정 — 내 정보, 혜택 알림(광고성 정보) 받기, 약관 보기, 탈퇴 */
export function MyAccountSection({ account, actions }: { account: MyAccount; actions?: AccountActions }) {
  const [marketing, setMarketing] = useState(account.marketing);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [bye, setBye] = useState(false);
  const [pending, start] = useTransition();

  const toggle = (on: boolean) =>
    start(async () => {
      if (!actions) return setNote({ bad: false, text: "체험 모드라 저장되지 않아요." });
      const r = await actions.setMarketing(on);
      if (!r.ok) return setNote({ bad: true, text: r.message });
      setMarketing(on);
      setNote({ bad: false, text: on ? "혜택·이벤트 알림을 받아요." : "혜택·이벤트 알림을 껐어요." });
    });

  return (
    <>
      <Card title="내 정보">
        <dl className="ac-info">
          <div>
            <dt>이름</dt>
            <dd>{account.name}</dd>
          </div>
          <div>
            <dt>휴대폰 번호 (로그인 아이디)</dt>
            <dd className="num">{phoneText(account.phone)}</dd>
          </div>
        </dl>
      </Card>

      <Card title="혜택·이벤트 알림">
        <div className="ac-row">
          <p>
            새 기능, 할인, 이벤트 소식을 문자·알림톡·이메일로 받아요. 꺼도 서비스 알림(예약, 정산, 직원)은 그대로 와요.
          </p>
          <Switch checked={marketing} onChange={toggle} label="혜택·이벤트 알림 받기" disabled={pending} />
        </div>
        {note && (
          <p className={note.bad ? "se-msg is-bad" : "se-msg"} role="status">
            {note.text}
          </p>
        )}
      </Card>

      <Card title="약관과 개인정보">
        <ul className="ac-links">
          <li>
            <Link href="/app/terms">이용약관</Link>
          </li>
          <li>
            <Link href="/app/privacy">개인정보 처리방침</Link>
          </li>
        </ul>
      </Card>

      <Card title="탈퇴">
        <div className="ac-row">
          <p>계정과 개인정보를 지우고 우주스테이·우주밸리를 그만 써요.</p>
          <AxButton variant="alert" size="sm" onClick={() => setBye(true)}>
            탈퇴하기
          </AxButton>
        </div>
      </Card>
      {bye && (
        <WithdrawDialog hasPassword={account.hasPassword} withdraw={actions?.withdraw} onClose={() => setBye(false)} />
      )}
    </>
  );
}
