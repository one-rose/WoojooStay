"use client";

import { useState } from "react";
import type {
  ActionResult,
  ExpenseCategory,
  FixedCostInput,
  FixedCostItem,
  PayMethod,
  VendorActions,
  VendorDetail,
  VendorInput,
  VendorList,
  VendorRow,
  VendorTerms,
} from "@/core";
import { cx, formatNumber, formatWon } from "@/shared";
import { Badge, Card, Field, Modal, PmButton, Stat, StatRow, TableWrap, type BadgeTone } from "../../components";
import { EXPENSE_LABEL } from "./expense-labels";

type Run = (fn: () => Promise<ActionResult<unknown>>, done: string, after?: () => void) => void;
const won = formatWon;
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const digits = (v: string) => Number(v.replace(/\D/g, "")) || 0;

export const TERMS_LABEL = (t: VendorTerms, payDay: number | null) =>
  t === "perOrder" ? "건별" : t === "monthEnd" ? "월말" : t === "monthly" ? `매월 ${payDay ?? 10}일` : "카드";
export const METHOD_LABEL: Record<PayMethod, string> = { transfer: "계좌이체", card: "카드", cash: "현금" };

/** 거래처 상태 한 칸 — 연체 · 명세서 확인 · 일부 지급 · 지급 예정 · 미지급 · 카드 결제 · 지급 완료 */
function vendorStatus(v: VendorRow): { tone: BadgeTone; label: string } {
  if (!v.isActive) return { tone: "neutral", label: "거래 중지" };
  if (v.overdue) return { tone: "bad", label: "연체" };
  if (v.uncheckedCount > 0) return { tone: "warn", label: "명세서 확인" };
  if (v.unpaid > 0 && v.paid > 0) return { tone: "warn", label: "일부 지급" };
  if (v.unpaid > 0 && v.dueDate) return { tone: "info", label: `지급 예정 ${md(v.dueDate)}` };
  if (v.unpaid > 0) return { tone: "warn", label: "미지급" };
  if (v.terms === "card" && v.invoiced > 0) return { tone: "neutral", label: "카드 결제" };
  if (v.invoiced > 0) return { tone: "ok", label: "지급 완료" };
  return { tone: "neutral", label: "거래 없음" };
}

/* ── 거래처 ── */

export function VendorsPanel({
  list,
  actions,
  today,
  pending,
  run,
  onNewVendor,
  onEditVendor,
}: {
  list: VendorList;
  actions?: VendorActions;
  today: string;
  pending: boolean;
  run: Run;
  onNewVendor: () => void;
  onEditVendor: (v: VendorRow) => void;
}) {
  const m = Number(list.month.slice(5));
  const [pick, setPick] = useState<string | null>(list.vendors[0]?.id ?? null);
  const [detail, setDetail] = useState<{ id: string; data: VendorDetail } | null>(
    list.sampleDetail && list.vendors[0] ? { id: list.vendors[0].id, data: list.sampleDetail } : null,
  );
  const [dialog, setDialog] = useState<"invoice" | "payment" | null>(null);
  const v = list.vendors.find((x) => x.id === pick) ?? null;

  const open = async (id: string) => {
    setPick(id);
    if (!actions) return setDetail(list.sampleDetail ? { id, data: list.sampleDetail } : null);
    const r = await actions.vendorDetail(id, list.month);
    if (r.ok) setDetail({ id, data: r.data });
  };
  const refresh = () => v && open(v.id);

  return (
    <>
      <StatRow cols={3}>
        <Stat
          icon="bank"
          label="등록 거래처"
          value={formatNumber(list.totals.vendors)}
          suffix="곳"
          foot="거래 중인 곳"
        />
        <Stat
          icon="money_bag"
          label={`${m}월 매입액`}
          prefix="₩"
          value={formatNumber(list.totals.invoiced)}
          foot={`거래명세서 ${formatNumber(list.totals.invoiceCount)}건`}
        />
        <Stat
          icon="credit_card"
          label="미지급금"
          prefix="₩"
          value={formatNumber(list.totals.unpaid)}
          foot={
            list.totals.overdue
              ? `${list.totals.unpaidVendors}개 거래처, 연체 ${list.totals.overdue}건`
              : `${list.totals.unpaidVendors}개 거래처`
          }
        />
      </StatRow>
      <div className="ex-vgrid">
        <Card
          title="거래처"
          flush
          action={
            <PmButton size="sm" icon="plus" onClick={onNewVendor}>
              거래처 등록
            </PmButton>
          }
        >
          <TableWrap>
            <table className="pm-table">
              <thead>
                <tr>
                  <th>거래처</th>
                  <th>분류</th>
                  <th>정산</th>
                  <th className="is-num">건수</th>
                  <th className="is-num">매입액</th>
                  <th className="is-num">미지급</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {list.vendors.length === 0 && (
                  <tr>
                    <td colSpan={7} className="is-muted">
                      아직 거래처가 없어요. 세탁·청소용역·소모품 업체를 &lsquo;거래처 등록&rsquo;으로 넣어 보세요.
                    </td>
                  </tr>
                )}
                {list.vendors.map((x) => {
                  const st = vendorStatus(x);
                  return (
                    <tr key={x.id} className={cx("ex-vrow", pick === x.id && "is-on", !x.isActive && "is-off")}>
                      <td>
                        <button type="button" className="ex-vname" onClick={() => open(x.id)}>
                          {x.name}
                        </button>
                      </td>
                      <td>
                        <span className="ex-tag">{EXPENSE_LABEL[x.category]}</span>
                      </td>
                      <td>{TERMS_LABEL(x.terms, x.payDay)}</td>
                      <td className="is-num">{formatNumber(x.invoiceCount)}건</td>
                      <td className="is-num">{won(x.invoiced)}</td>
                      <td className="is-num">
                        <strong>{x.unpaid ? won(x.unpaid) : "—"}</strong>
                      </td>
                      <td>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        </Card>

        {v && (
          <Card
            title={v.name}
            action={
              <PmButton size="sm" variant="ghost" onClick={() => onEditVendor(v)}>
                고치기
              </PmButton>
            }
          >
            <dl className="ex-vinfo">
              <dt>분류</dt>
              <dd>{EXPENSE_LABEL[v.category]}</dd>
              <dt>담당자</dt>
              <dd>{[v.contactName, v.phone].filter(Boolean).join(", ") || "—"}</dd>
              <dt>결제 계좌</dt>
              <dd>{v.accountMasked ? `${v.bankName ?? ""} ${v.accountMasked} (${v.accountHolder ?? v.name})` : "—"}</dd>
              <dt>정산 조건</dt>
              <dd>{TERMS_LABEL(v.terms, v.payDay)}</dd>
              <dt>{m}월 매입/지급</dt>
              <dd className="num">
                {won(v.invoiced)} / {won(v.paid)}
              </dd>
            </dl>
            {detail?.id === v.id && (
              <>
                <h3 className="ex-vsub">
                  {m}월 거래명세서 {detail.data.invoices.length}건
                </h3>
                <ul className="ex-vlist">
                  {detail.data.invoices.length === 0 && <li className="is-muted">이번 달 명세서가 없어요.</li>}
                  {detail.data.invoices.map((i) => (
                    <li key={i.id}>
                      <span>
                        <span className="num">{md(i.date)}</span> {i.memo ?? "거래명세서"}
                      </span>
                      <span className="ex-vlist__r">
                        <span className="num">{won(i.amount)}</span>
                        {i.checked ? (
                          <Badge tone="ok">확인</Badge>
                        ) : (
                          <PmButton
                            size="sm"
                            disabled={pending}
                            onClick={() =>
                              run(() => actions!.checkInvoice(i.id), "명세서를 확인하고 매입으로 잡았어요.", refresh)
                            }
                          >
                            확인
                          </PmButton>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <h3 className="ex-vsub">{m}월 지급 내역</h3>
                <ul className="ex-vlist">
                  {detail.data.payments.length === 0 && <li className="is-muted">이번 달 지급이 없어요.</li>}
                  {detail.data.payments.map((p) => (
                    <li key={p.id}>
                      <span>
                        <span className="num">{md(p.date)}</span> {METHOD_LABEL[p.method]}
                        {p.memo ? `, ${p.memo}` : ""}
                      </span>
                      <span className="num">{won(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="ex-vbtns">
              <PmButton icon="plus" onClick={() => setDialog("invoice")}>
                명세서 등록
              </PmButton>
              <PmButton variant="primary" disabled={v.unpaid <= 0} onClick={() => setDialog("payment")}>
                지급 처리
              </PmButton>
            </div>
          </Card>
        )}
      </div>

      {dialog === "invoice" && v && (
        <AmountDialog
          title={`${v.name} 거래명세서 등록`}
          desc="확인한 명세서는 매입(지출)으로 바로 잡혀요. 금액이 맞는지 모르겠으면 '확인 필요'로 두세요."
          today={today}
          pending={pending}
          withCheck
          onClose={() => setDialog(null)}
          onSubmit={(f) =>
            run(
              () => actions!.addInvoice(v.id, { date: f.date, amount: f.amount, memo: f.memo, checked: f.checked }),
              `${v.name} 명세서 ${won(f.amount)}을 등록했어요.`,
              () => {
                setDialog(null);
                refresh();
              },
            )
          }
        />
      )}
      {dialog === "payment" && v && (
        <AmountDialog
          title={`${v.name} 지급 처리`}
          desc={`미지급금 ${won(v.unpaid)}`}
          today={today}
          pending={pending}
          initial={v.unpaid}
          withMethod
          onClose={() => setDialog(null)}
          onSubmit={(f) =>
            run(
              () => actions!.addPayment(v.id, { date: f.date, amount: f.amount, method: f.method, memo: f.memo }),
              `${v.name}에 ${won(f.amount)} 지급했어요.`,
              () => {
                setDialog(null);
                refresh();
              },
            )
          }
        />
      )}
    </>
  );
}

function AmountDialog({
  title,
  desc,
  today,
  pending,
  initial,
  withCheck,
  withMethod,
  onClose,
  onSubmit,
}: {
  title: string;
  desc: string;
  today: string;
  pending: boolean;
  initial?: number;
  withCheck?: boolean;
  withMethod?: boolean;
  onClose: () => void;
  onSubmit: (f: { date: string; amount: number; memo?: string; checked: boolean; method: PayMethod }) => void;
}) {
  const [f, setF] = useState({
    date: today,
    amount: initial ? formatNumber(initial) : "",
    memo: "",
    checked: true,
    method: "transfer" as PayMethod,
  });
  const amount = digits(f.amount);
  return (
    <Modal
      title={title}
      desc={desc}
      onClose={onClose}
      footer={
        <>
          <PmButton variant="ghost" onClick={onClose}>
            취소
          </PmButton>
          <PmButton
            variant="primary"
            disabled={pending || amount <= 0 || !f.date}
            onClick={() => onSubmit({ ...f, amount, memo: f.memo.trim() || undefined })}
          >
            {pending ? "저장 중…" : "저장"}
          </PmButton>
        </>
      }
    >
      <div className="ex-form__row">
        <Field label="날짜">
          <input
            className="pm-input num"
            type="date"
            max={today}
            value={f.date}
            onChange={(e) => setF((x) => ({ ...x, date: e.target.value }))}
          />
        </Field>
        <Field label="금액">
          <input
            className="pm-input num"
            inputMode="numeric"
            value={f.amount}
            onChange={(e) =>
              setF((x) => ({ ...x, amount: e.target.value ? formatNumber(digits(e.target.value)) : "" }))
            }
          />
        </Field>
      </div>
      {withMethod && (
        <Field label="결제 방법">
          <select
            className="pm-input"
            value={f.method}
            onChange={(e) => setF((x) => ({ ...x, method: e.target.value as PayMethod }))}
          >
            {(Object.keys(METHOD_LABEL) as PayMethod[]).map((k) => (
              <option key={k} value={k}>
                {METHOD_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="메모 (선택)">
        <input
          className="pm-input"
          maxLength={200}
          value={f.memo}
          placeholder={withCheck ? "예: 린넨 세탁 4차" : "예: 12월분"}
          onChange={(e) => setF((x) => ({ ...x, memo: e.target.value }))}
        />
      </Field>
      {withCheck && (
        <label className="ex-check">
          <input
            type="checkbox"
            checked={!f.checked}
            onChange={(e) => setF((x) => ({ ...x, checked: !e.target.checked }))}
          />
          금액을 아직 확인하지 못했어요 (확인 필요로 두기)
        </label>
      )}
    </Modal>
  );
}

const CATS = Object.keys(EXPENSE_LABEL) as ExpenseCategory[];

/** 거래처 등록 · 고치기 */
export function VendorDialog({
  vendor,
  pending,
  onClose,
  onSubmit,
  onRemove,
}: {
  vendor: VendorRow | null;
  pending: boolean;
  onClose: () => void;
  onSubmit: (input: VendorInput) => void;
  onRemove?: () => void;
}) {
  const [f, setF] = useState({
    name: vendor?.name ?? "",
    category: vendor?.category ?? ("laundry" as ExpenseCategory),
    contactName: vendor?.contactName ?? "",
    phone: vendor?.phone ?? "",
    bankName: vendor?.bankName ?? "",
    accountNo: "",
    accountHolder: vendor?.accountHolder ?? "",
    terms: vendor?.terms ?? ("monthEnd" as VendorTerms),
    payDay: String(vendor?.payDay ?? 10),
    memo: vendor?.memo ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const acctOk = !f.accountNo || /^[0-9-]{6,30}$/.test(f.accountNo.trim());
  return (
    <Modal
      title={vendor ? `${vendor.name} 고치기` : "거래처 등록"}
      desc="정산 조건에 맞춰 지급 예정일과 연체를 알려 드려요. 계좌번호는 암호화해서 보관해요."
      onClose={onClose}
      wide
      footer={
        <>
          {vendor && onRemove && (
            <PmButton variant="quiet" className="ex-vdel" onClick={onRemove}>
              삭제
            </PmButton>
          )}
          <PmButton variant="ghost" onClick={onClose}>
            취소
          </PmButton>
          <PmButton
            variant="primary"
            disabled={pending || !f.name.trim() || !acctOk}
            onClick={() =>
              onSubmit({
                name: f.name.trim(),
                category: f.category,
                contactName: f.contactName.trim() || undefined,
                phone: f.phone.trim() || undefined,
                bankName: f.bankName.trim() || undefined,
                accountNo: f.accountNo.trim() || undefined,
                accountHolder: f.accountHolder.trim() || undefined,
                terms: f.terms,
                payDay: f.terms === "monthly" ? Math.min(31, Math.max(1, digits(f.payDay))) : undefined,
                memo: f.memo.trim() || undefined,
              })
            }
          >
            {pending ? "저장 중…" : "저장"}
          </PmButton>
        </>
      }
    >
      <div className="ex-form__row">
        <Field label="거래처 이름">
          <input className="pm-input" maxLength={40} value={f.name} onChange={set("name")} placeholder="예: 크린린넨" />
        </Field>
        <Field label="분류">
          <select className="pm-input" value={f.category} onChange={set("category")}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {EXPENSE_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="ex-form__row">
        <Field label="정산 조건">
          <select className="pm-input" value={f.terms} onChange={set("terms")}>
            <option value="monthEnd">월말 (말일 지급)</option>
            <option value="monthly">월말 마감, 다음 달 지급일</option>
            <option value="perOrder">건별</option>
            <option value="card">카드 결제</option>
          </select>
        </Field>
        {f.terms === "monthly" ? (
          <Field label="지급일 (매월)">
            <input className="pm-input num" inputMode="numeric" value={f.payDay} onChange={set("payDay")} />
          </Field>
        ) : (
          <Field label="담당자 (선택)">
            <input className="pm-input" maxLength={20} value={f.contactName} onChange={set("contactName")} />
          </Field>
        )}
      </div>
      {f.terms !== "card" && (
        <div className="ex-form__row">
          <Field label="은행">
            <input
              className="pm-input"
              maxLength={20}
              value={f.bankName}
              onChange={set("bankName")}
              placeholder="예: 국민"
            />
          </Field>
          <Field
            label="계좌번호"
            hint={vendor?.accountMasked ? `지금 ${vendor.accountMasked} — 바꿀 때만 입력` : "숫자와 - 만"}
          >
            <input className="pm-input num" inputMode="numeric" value={f.accountNo} onChange={set("accountNo")} />
          </Field>
        </div>
      )}
      <div className="ex-form__row">
        <Field label="예금주 (선택)">
          <input className="pm-input" maxLength={30} value={f.accountHolder} onChange={set("accountHolder")} />
        </Field>
        <Field label="연락처 (선택)">
          <input className="pm-input num" inputMode="tel" maxLength={20} value={f.phone} onChange={set("phone")} />
        </Field>
      </div>
      {!acctOk && <p className="pm-error">계좌번호는 숫자와 - 만 넣어 주세요.</p>}
    </Modal>
  );
}

/* ── 지급 관리 ── */

export function PayPanel({
  list,
  actions,
  today,
  pending,
  run,
}: {
  list: VendorList;
  actions?: VendorActions;
  today: string;
  pending: boolean;
  run: Run;
}) {
  const m = Number(list.month.slice(5));
  const due = list.vendors.filter((v) => v.unpaid > 0);
  const [picked, setPicked] = useState<string[]>(due.filter((v) => !v.uncheckedCount).map((v) => v.id));
  const sel = due.filter((v) => picked.includes(v.id));
  const total = sel.reduce((s, v) => s + v.unpaid, 0);
  const paidList = list.vendors.filter((v) => v.paid > 0);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <>
      <StatRow cols={3}>
        <Stat
          icon="money_bag"
          label={`${m}월 매입액`}
          prefix="₩"
          value={formatNumber(list.totals.invoiced)}
          foot={`${list.vendors.filter((v) => v.invoiced > 0).length}개 거래처, ${formatNumber(list.totals.invoiceCount)}건`}
        />
        <Stat
          icon="check_mark_button"
          label="지급액"
          prefix="₩"
          value={formatNumber(list.totals.paid)}
          foot="카드 결제 포함"
        />
        <Stat
          icon="credit_card"
          label="미지급금"
          prefix="₩"
          value={formatNumber(list.totals.unpaid)}
          foot={`${list.totals.unpaidVendors}개 거래처${list.totals.overdue ? `, 연체 ${list.totals.overdue}건` : ""}`}
        />
      </StatRow>
      <div className="ex-vgrid ex-vgrid--pay">
        <Card title="미지급 거래처" meta="확인된 명세서만 미지급금에 들어가요" flush>
          <TableWrap>
            <table className="pm-table">
              <thead>
                <tr>
                  <th>
                    <span className="pm-sr">선택</span>
                  </th>
                  <th>거래처</th>
                  <th>계좌</th>
                  <th>지급일</th>
                  <th className="is-num">지급 예정액</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {due.length === 0 && (
                  <tr>
                    <td colSpan={6} className="is-muted">
                      미지급금이 없어요.
                    </td>
                  </tr>
                )}
                {due.map((v) => {
                  const st = vendorStatus(v);
                  return (
                    <tr key={v.id}>
                      <td>
                        <input
                          type="checkbox"
                          className="ex-pick"
                          aria-label={`${v.name} 선택`}
                          checked={picked.includes(v.id)}
                          onChange={() => toggle(v.id)}
                        />
                      </td>
                      <td>
                        <strong>{v.name}</strong>
                        <small className="ex-sub">{EXPENSE_LABEL[v.category]}</small>
                      </td>
                      <td>
                        {v.accountMasked ? (
                          `${v.bankName ?? ""} ${v.accountMasked}`
                        ) : (
                          <span className="is-muted">계좌 없음</span>
                        )}
                      </td>
                      <td className={cx(v.overdue && "ex-late")}>
                        {v.dueDate ? `${md(v.dueDate)}${v.overdue ? " 연체" : ""}` : "—"}
                      </td>
                      <td className="is-num">
                        <strong>{won(v.unpaid)}</strong>
                      </td>
                      <td>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
          {due.length > 0 && (
            <div className="ex-paybar">
              <p>
                선택 {sel.length}건 <strong className="num">{won(total)}</strong>
              </p>
              <div className="ex-paybar__btns">
                {actions ? (
                  <a
                    className={cx("pm-btn pm-btn--ghost", sel.length === 0 && "is-disabled")}
                    aria-disabled={sel.length === 0}
                    href={
                      sel.length ? `/app/expenses/transfer-file?vendorIds=${sel.map((v) => v.id).join(",")}` : undefined
                    }
                    download
                  >
                    대량이체 파일
                  </a>
                ) : (
                  <PmButton onClick={() => run(async () => ({ ok: true, data: undefined }), "")}>
                    대량이체 파일
                  </PmButton>
                )}
                <PmButton
                  variant="primary"
                  disabled={pending || sel.length === 0}
                  onClick={() =>
                    run(
                      () =>
                        actions!.batchPay(
                          today,
                          sel.map((v) => ({ vendorId: v.id, amount: v.unpaid })),
                        ),
                      `${sel.length}개 거래처 ${won(total)} 지급 처리했어요.`,
                      () => setPicked([]),
                    )
                  }
                >
                  지급 처리
                </PmButton>
              </div>
            </div>
          )}
          <p className="ex-payfoot">
            대량이체 파일은 인터넷뱅킹 대량이체에 그대로 올릴 수 있어요(사장님만). 이체한 뒤 &lsquo;지급 처리&rsquo;를
            눌러 주세요.
          </p>
        </Card>
        <Card title={`${m}월 지급 내역`}>
          <ul className="ex-vlist">
            {paidList.length === 0 && <li className="is-muted">이번 달 지급이 없어요.</li>}
            {paidList.map((v) => (
              <li key={v.id}>
                <span>
                  {v.name}
                  <small className="ex-sub">{v.terms === "card" ? "카드 결제" : TERMS_LABEL(v.terms, v.payDay)}</small>
                </span>
                <span className="num">{won(v.paid)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

/* ── 고정비 ── */

export function FixedPanel({
  fixed,
  monthTotal,
  pending,
  run,
  actions,
  onEdit,
}: {
  fixed: { items: readonly FixedCostItem[]; monthly: number };
  /** 이번 달 전체 지출 — 고정비 비중 */
  monthTotal: number;
  pending: boolean;
  run: Run;
  actions?: VendorActions;
  onEdit: (f: FixedCostItem | null) => void;
}) {
  const next = fixed.items.filter((f) => f.isActive).toSorted((a, b) => a.nextDate.localeCompare(b.nextDate));
  const nextMonth = next[0]?.nextDate.slice(0, 7);
  return (
    <div className="ex-vgrid ex-vgrid--fixed">
      <Card title={`고정비 ${fixed.items.length}건`} meta="금액이 바뀐 달은 해당 월만 지출에서 고쳐요" flush>
        <TableWrap>
          <table className="pm-table">
            <thead>
              <tr>
                <th>항목</th>
                <th>분류</th>
                <th>지급일</th>
                <th>결제 방법</th>
                <th className="is-num">금액</th>
                <th>자동 등록</th>
              </tr>
            </thead>
            <tbody>
              {fixed.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="is-muted">
                    월세·기장료·렌탈료처럼 매달 나가는 비용을 등록해 보세요.
                  </td>
                </tr>
              )}
              {fixed.items.map((f) => (
                <tr key={f.id} className={cx(!f.isActive && "is-off")}>
                  <td>
                    <button type="button" className="ex-vname" onClick={() => onEdit(f)}>
                      {f.name}
                    </button>
                  </td>
                  <td>
                    <span className="ex-tag">{EXPENSE_LABEL[f.category]}</span>
                  </td>
                  <td>매월 {f.payDay}일</td>
                  <td>{METHOD_LABEL[f.method]}</td>
                  <td className="is-num">
                    <strong>{won(f.amount)}</strong>
                  </td>
                  <td>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={f.isActive}
                      aria-label={`${f.name} 자동 등록`}
                      className={cx("ex-switch", f.isActive && "is-on")}
                      disabled={pending}
                      onClick={() =>
                        run(
                          () =>
                            actions!.saveFixed(f.id, {
                              name: f.name,
                              category: f.category,
                              amount: f.amount,
                              payDay: f.payDay,
                              method: f.method,
                              isActive: !f.isActive,
                            }),
                          f.isActive ? `${f.name} 자동 등록을 껐어요.` : `${f.name} 자동 등록을 켰어요.`,
                        )
                      }
                    >
                      <span />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            {fixed.items.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4}>월 합계</td>
                  <td className="is-num">
                    <strong>{won(fixed.monthly)}</strong>
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </TableWrap>
      </Card>
      <div className="ex-vside">
        <Stat
          icon="spiral_calendar"
          label="월 고정비"
          prefix="₩"
          value={formatNumber(fixed.monthly)}
          foot={monthTotal ? `이번 달 지출의 ${((fixed.monthly / monthTotal) * 100).toFixed(1)}%` : "이번 달 지출 없음"}
        />
        <Card title={nextMonth ? `${Number(nextMonth.slice(5))}월 지급 예정` : "지급 예정"}>
          <ul className="ex-vlist">
            {next.length === 0 && <li className="is-muted">자동 등록이 켜진 고정비가 없어요.</li>}
            {next.map((f) => (
              <li key={f.id}>
                <span>
                  <span className="num ex-due">{md(f.nextDate)}</span> {f.name}
                </span>
                <span className="num">{won(f.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="ex-payfoot">지급일 아침 6시에 지출로 자동 등록돼요.</p>
        </Card>
      </div>
    </div>
  );
}

/** 고정비 등록 · 고치기 */
export function FixedDialog({
  item,
  pending,
  onClose,
  onSubmit,
  onRemove,
}: {
  item: FixedCostItem | null;
  pending: boolean;
  onClose: () => void;
  onSubmit: (input: FixedCostInput) => void;
  onRemove?: () => void;
}) {
  const [f, setF] = useState({
    name: item?.name ?? "",
    category: item?.category ?? ("etc" as ExpenseCategory),
    amount: item ? formatNumber(item.amount) : "",
    payDay: String(item?.payDay ?? 25),
    method: item?.method ?? ("transfer" as PayMethod),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const amount = digits(f.amount);
  const day = digits(f.payDay);
  return (
    <Modal
      title={item ? `${item.name} 고치기` : "고정비 등록"}
      desc="매달 지급일에 지출로 자동 등록돼요. 그 달에 없는 날(31일 등)은 말일에 등록해요."
      onClose={onClose}
      footer={
        <>
          {item && onRemove && (
            <PmButton variant="quiet" className="ex-vdel" onClick={onRemove}>
              삭제
            </PmButton>
          )}
          <PmButton variant="ghost" onClick={onClose}>
            취소
          </PmButton>
          <PmButton
            variant="primary"
            disabled={pending || !f.name.trim() || amount <= 0 || day < 1 || day > 31}
            onClick={() =>
              onSubmit({
                name: f.name.trim(),
                category: f.category,
                amount,
                payDay: day,
                method: f.method,
                isActive: item?.isActive ?? true,
              })
            }
          >
            {pending ? "저장 중…" : "저장"}
          </PmButton>
        </>
      }
    >
      <div className="ex-form__row">
        <Field label="항목">
          <input className="pm-input" maxLength={40} value={f.name} onChange={set("name")} placeholder="예: 월세" />
        </Field>
        <Field label="분류">
          <select className="pm-input" value={f.category} onChange={set("category")}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {EXPENSE_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="ex-form__row">
        <Field label="금액">
          <input
            className="pm-input num"
            inputMode="numeric"
            value={f.amount}
            onChange={(e) =>
              setF((x) => ({ ...x, amount: e.target.value ? formatNumber(digits(e.target.value)) : "" }))
            }
          />
        </Field>
        <Field label="지급일 (매월)">
          <input className="pm-input num" inputMode="numeric" value={f.payDay} onChange={set("payDay")} />
        </Field>
      </div>
      <Field label="결제 방법">
        <select className="pm-input" value={f.method} onChange={set("method")}>
          {(Object.keys(METHOD_LABEL) as PayMethod[]).map((k) => (
            <option key={k} value={k}>
              {METHOD_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
    </Modal>
  );
}
