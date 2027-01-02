"use server";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { CHANNEL_OPTIONS } from "@/core";
import type {
  ActionResult,
  BookingImportResult,
  ChannelId,
  ClockLocation,
  ExpenseInput,
  FloorPlanReading,
  GuestReview,
  ManualReviewInput,
  ScheduleCellInput,
  ScheduleKind,
  ScheduleKindInput,
  OpsActions,
  PortfolioPeople,
  RoomLog,
  RoomStatus,
  PropertyInput,
  ReplySettings,
  SettingsActions,
  SignupInput,
  StaffActions,
  StaffMonthAttendance,
  FixedCostInput,
  PayMethod,
  PropertyBuilding,
  VendorDetail,
  VendorInput,
} from "@/core";
import { redirect } from "next/navigation";
import {
  ApiAuthError,
  ApiError,
  findDemoProperty,
  isLiveApi,
  fromReplySettings,
  fromScheduleKind,
  toScheduleKind,
  pmsApi,
  toApiChannel,
  toApiRoomStatus,
  toPortfolioPeople,
  toReview,
  toRoomLog,
  toApiTerms,
  toVendorDetail,
  type ApiPlanCode,
} from "@/infrastructure";
import { safeAppPath } from "@/shared";
import { COOKIE, cookieOptions, getRepository, requireSession, serverApi } from "./session";

/**
 * 화면 → 우주스테이 API 서버 동작 (Server Functions)
 * 토큰은 서버 쿠키에서만 꺼내 쓰고, 화면에는 결과만 돌려준다.
 */

/** 실패 결과 — redirect·notFound 같은 Next 제어 흐름은 삼키지 않고 다시 던진다 */
function fail(e: unknown): { ok: false; message: string; errorCode?: string; status?: number } {
  unstable_rethrow(e);
  if (e instanceof ApiAuthError)
    return {
      ok: false,
      message: "로그인이 만료됐어요. 화면을 새로고침한 뒤 다시 시도해 주세요.",
      errorCode: e.errorCode,
    };
  if (e instanceof ApiError && e.status === 409)
    return {
      ok: false,
      message: e.message || "다른 사람이 먼저 바꿨어요. 최신 상태로 다시 불러올게요.",
      errorCode: e.errorCode,
      status: 409,
    };
  return e instanceof ApiError
    ? { ok: false, message: e.message, errorCode: e.errorCode, status: e.status }
    : { ok: false, message: "서버와 연결하지 못했어요. 잠시 후 다시 시도해 주세요." };
}

async function saveTokens(t: { accessToken: string; refreshToken: string; expiresIn: number }) {
  const jar = await cookies();
  jar.set(COOKIE.access, t.accessToken, cookieOptions(t.expiresIn - 30));
  jar.set(COOKIE.refresh, t.refreshToken, cookieOptions(30 * 86_400));
}

/** 로그인 후 갈 곳 — 업장이 있으면 첫 업장을 고르고 홈(2곳 이상이면 전체 현황), 없으면 온보딩 */
async function afterLogin(accessToken: string, next?: string): Promise<string> {
  const me = await (await serverApi(accessToken)).me();
  const jar = await cookies();
  const first = me.properties.find((p) => p.role !== "STAFF");
  // 직원(STAFF)만인 계정은 출퇴근 화면으로
  const staffOnly = !first ? me.properties[0] : undefined;
  if (staffOnly) {
    jar.set(COOKIE.property, staffOnly.id, cookieOptions(30 * 86_400));
    return "/app/me";
  }
  if (!first) {
    jar.delete(COOKIE.property);
    // 우주밸리에서 미리 채운 업장 등록 화면이면 그 주소 그대로
    return next?.startsWith("/app/onboarding?") ? safeAppPath(next, "/app/onboarding") : "/app/onboarding";
  }
  const current = jar.get(COOKIE.property)?.value;
  const keep = me.properties.find((p) => p.id === current && p.role !== "STAFF");
  jar.set(COOKIE.property, (keep ?? first).id, cookieOptions(30 * 86_400));
  const managed = me.properties.filter((p) => p.role !== "STAFF").length;
  return safeAppPath(next, managed >= 2 ? "/app/overview" : "/app");
}

/* ── 업장 전환 (F8) ── */

/** 업장을 바꿔도 그대로 열 수 있는 화면만 — 그 밖(전체 현황 · 업장별 상세 주소 등)은 그 업장 홈으로 */
function sectionPath(next: string): string {
  const path = safeAppPath(next.split(/[?#]/)[0], "/app");
  if (path.startsWith("/app/overview") || path.startsWith("/app/me") || path.startsWith("/app/onboarding"))
    return "/app";
  // ?month= 처럼 화면을 정하는 값은 그대로 (업장 비교 → 그 달 매출장부)
  const raw = next.includes("?") ? next.slice(next.indexOf("?")).split("#")[0] : "";
  const query = /^\?[\w=&%.-]*$/.test(raw) ? raw : "";
  return path + query;
}

/**
 * 업장 전환 — 내가 사장님·매니저인 업장인지 API(me)로 확인하고 업장 쿠키를 바꾼 뒤,
 * 보던 메뉴 그대로(next) 그 업장 화면을 연다. 체험 모드는 예시 업장 10곳 중에서.
 */
export async function switchPropertyAction(propertyId: string, next: string): Promise<{ ok: false; message: string }> {
  const target = sectionPath(next);
  if (!isLiveApi) {
    if (!findDemoProperty(propertyId)) return { ok: false, message: "업장을 찾지 못했어요." };
    (await cookies()).set(COOKIE.property, propertyId, cookieOptions(30 * 86_400));
    redirect(target);
  }
  const s = await requireSession();
  let allowed = false;
  try {
    const me = await (await serverApi(s.accessToken)).me();
    allowed = me.properties.some((p) => p.id === propertyId && p.role !== "STAFF");
  } catch (e) {
    return fail(e);
  }
  if (!allowed) return { ok: false, message: "이 업장을 관리할 권한이 없어요." };
  (await cookies()).set(COOKIE.property, propertyId, cookieOptions(30 * 86_400));
  redirect(target);
}

/** 로그인한 API 호출기 — try 바깥에서 부른다 (로그인 화면으로 보내는 redirect 가 삼켜지지 않게) */
async function authed() {
  const s = await requireSession();
  return { api: await serverApi(s.accessToken), propertyId: s.propertyId ?? "" };
}

/* ── 가입 · 로그인 (F0-01) ── */

export async function sendCodeAction(
  phone: string,
  purpose: "signup" | "reset" | "link" = "signup",
): Promise<ActionResult<{ devCode?: string }>> {
  try {
    const r = await (await serverApi()).sendCode(phone, purpose);
    return { ok: true, data: { devCode: r.devCode } };
  } catch (e) {
    return fail(e);
  }
}

export async function signupAction(input: SignupInput, next?: string): Promise<ActionResult<{ next: string }>> {
  try {
    const api = await serverApi();
    const { verificationToken } = await api.verifyCode(input.phone, "signup", input.code);
    const res = await api.signup({
      verificationToken,
      name: input.name,
      email: input.email || undefined,
      password: input.password,
      agreements: { terms: true, privacy: true, marketing: input.marketing },
    });
    await saveTokens(res);
    // 초대 링크로 들어와 가입한 경우엔 초대 수락 화면으로 돌아간다
    return { ok: true, data: { next: next?.startsWith("/app/invite") ? next : "/app/onboarding" } };
  } catch (e) {
    return fail(e);
  }
}

export async function loginAction(
  phone: string,
  password: string,
  next?: string,
): Promise<ActionResult<{ next: string }>> {
  try {
    const res = await (await serverApi()).login(phone, password);
    await saveTokens(res);
    if (next?.startsWith("/app/invite")) return { ok: true, data: { next } };
    return { ok: true, data: { next: await afterLogin(res.accessToken, next) } };
  } catch (e) {
    return fail(e);
  }
}

/** 카카오·구글로 처음 들어온 사람 — 휴대폰 인증 후 그 번호 계정에 붙인다 (번호 계정이 없으면 새로 만든다) */
export async function linkSocialAction(
  input: { phone: string; code: string; name: string; marketing: boolean },
  next?: string,
): Promise<ActionResult<{ next: string }>> {
  const jar = await cookies();
  const linkToken = jar.get(COOKIE.link)?.value;
  if (!linkToken) return { ok: false, message: "시간이 지났어요. 카카오·구글 로그인을 다시 눌러 주세요." };
  try {
    const api = await serverApi();
    const { verificationToken } = await api.verifyCode(input.phone, "link", input.code);
    const res = await api.socialLink({
      linkToken,
      verificationToken,
      name: input.name.trim() || undefined,
      agreements: { terms: true, privacy: true, marketing: input.marketing },
    });
    jar.delete(COOKIE.link);
    await saveTokens(res);
    return { ok: true, data: { next: await afterLogin(res.accessToken, next) } };
  } catch (e) {
    return fail(e);
  }
}

/** 비밀번호 재설정 — 휴대폰 인증(reset) 후 새 비밀번호 */
export async function resetPasswordAction(phone: string, code: string, password: string): Promise<ActionResult> {
  try {
    const api = await serverApi();
    const { verificationToken } = await api.verifyCode(phone, "reset", code);
    await api.resetPassword(verificationToken, password);
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}

/** 직원 초대 수락 — 초대받은 번호로 로그인한 상태여야 한다 */
export async function acceptInvitationAction(
  token: string,
): Promise<ActionResult<{ next: string; propertyName: string | null }>> {
  const { api } = await authed();
  try {
    const r = await api.acceptInvitation(token);
    (await cookies()).set(COOKIE.property, r.propertyId, cookieOptions(30 * 86_400));
    const me = await api.me().catch(() => null);
    const name = me?.properties.find((p) => p.id === r.propertyId)?.name ?? null;
    // 관리하는 업장(사장님·매니저)이 2곳 이상이 되면 전체 현황부터
    const managed = me?.properties.filter((p) => p.role !== "STAFF").length ?? 0;
    const next = r.role === "STAFF" ? "/app/me" : managed >= 2 ? "/app/overview" : "/app";
    return { ok: true, data: { next, propertyName: name } };
  } catch (e) {
    return fail(e);
  }
}

/* ── 온보딩 (F0-02, F0-04) ── */

export async function checkBizNoAction(bizNo: string) {
  const { api } = await authed();
  try {
    const r = await api.checkBizNo(bizNo.replace(/\D/g, ""));
    return { ok: true as const, data: { status: r.status } };
  } catch (e) {
    return fail(e);
  }
}

export async function createPropertyAction(input: PropertyInput): Promise<ActionResult<{ id: string }>> {
  const { api } = await authed();
  try {
    const p = await api.createProperty({ ...input, type: input.type.toUpperCase() });
    const jar = await cookies();
    jar.set(COOKIE.property, p.id, cookieOptions(30 * 86_400));
    // 온보딩을 이어서 하는 중 — 이 업장이면 온보딩 화면이 홈으로 보내지 않고 채널 연결부터 잇는다
    jar.set(COOKIE.onboarding, p.id, cookieOptions(86_400));
    return { ok: true, data: { id: p.id } };
  } catch (e) {
    return fail(e);
  }
}

/** 온보딩을 마쳤으면 이어하기 표시를 지운다 */
export async function finishOnboardingAction() {
  (await cookies()).delete(COOKIE.onboarding);
}

/** 채널 연결 뒤 첫 가치 — 답글 기다리는 리뷰 수 + 별점 낮은 것 한 건 (초안 미리보기) */
export async function previewDraftsAction(): Promise<ActionResult<{ count: number; sample: GuestReview | null }>> {
  const { api, propertyId } = await authed();
  try {
    const waiting = (await api.allReviews(propertyId)).map(toReview).filter((r) => r.status === "unanswered");
    const sample = [...waiting].sort((a, b) => a.rating - b.rating || b.postedAt.localeCompare(a.postedAt))[0] ?? null;
    return { ok: true, data: { count: waiting.length, sample } };
  } catch (e) {
    return fail(e);
  }
}

export async function connectChannelAction(
  channel: ChannelId,
  loginId: string,
  password: string,
): Promise<ActionResult<{ newReviews: number }>> {
  const { api, propertyId } = await authed();
  try {
    const r = await api.connectChannel(propertyId, toApiChannel(channel), loginId, password);
    return { ok: true, data: { newReviews: r.newReviews } };
  } catch (e) {
    return fail(e);
  }
}

export async function syncChannelAction(channel: ChannelId) {
  return act((api, pid) => api.syncChannel(pid, toApiChannel(channel)));
}

export async function disconnectChannelAction(channel: ChannelId) {
  return act((api, pid) => api.disconnectChannel(pid, toApiChannel(channel)));
}

/* ── AI 리뷰 (F1-03, F1-04, F1-07) ── */

/** forProperty: 통합 리뷰함에서 다른 업장 리뷰에 답글 — 권한은 API 가 업장마다 확인한다 */
export async function replyAction(
  reviewId: string,
  text: string,
  forProperty?: string,
): Promise<ActionResult<{ review: GuestReview; copyTo: string | null }>> {
  const { api, propertyId } = await authed();
  try {
    const r = await api.reply(forProperty ?? propertyId, reviewId, text);
    const review = forProperty ? { ...toReview(r), propertyId: forProperty } : toReview(r);
    return { ok: true, data: { review, copyTo: r.copyTo ?? null } };
  } catch (e) {
    return fail(e);
  }
}

export async function addManualReviewAction(input: ManualReviewInput): Promise<ActionResult<{ review: GuestReview }>> {
  const { api, propertyId } = await authed();
  try {
    const r = await api.addManualReview(propertyId, {
      channel: toApiChannel(input.channel),
      rating: input.rating,
      body: input.body,
      author: input.author.trim() || undefined,
      roomType: input.roomType.trim() || undefined,
      postedAt: input.postedAt || undefined,
    });
    return { ok: true, data: { review: toReview(r) } };
  } catch (e) {
    return fail(e);
  }
}

/** 채널 예약 엑셀·CSV — dryRun 이면 읽은 결과만 */
export async function importBookingsAction(form: FormData): Promise<ActionResult<BookingImportResult>> {
  const { api, propertyId } = await authed();
  const file = form.get("file");
  const channel = String(form.get("channel") ?? "") as ChannelId;
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "올릴 파일을 골라 주세요." };
  if (!CHANNEL_OPTIONS.some((c) => c.id === channel)) return { ok: false, message: "채널을 골라 주세요." };
  try {
    const r = await api.importBookings(propertyId, toApiChannel(channel), file, form.get("dryRun") === "1");
    return { ok: true, data: r };
  } catch (e) {
    return fail(e);
  }
}

export async function redraftAction(
  reviewId: string,
  forProperty?: string,
): Promise<ActionResult<{ review: GuestReview }>> {
  const { api, propertyId } = await authed();
  try {
    const review = toReview(await api.redraft(forProperty ?? propertyId, reviewId));
    return { ok: true, data: { review: forProperty ? { ...review, propertyId: forProperty } : review } };
  } catch (e) {
    return fail(e);
  }
}

/** 리뷰를 현장에 전달 — 그 업장 인수인계로 남긴다 (통합 리뷰함이면 리뷰가 달린 업장, API 가 구성원인지 확인) */
export async function forwardReviewAction(body: string, forProperty?: string): Promise<ActionResult> {
  const { api, propertyId } = await authed();
  try {
    await api.addOpsNote(forProperty ?? propertyId, { kind: "HANDOVER", body: body.slice(0, 1000) });
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}

/** applyTo: 같은 말투·문구·자동 응대를 함께 저장할 다른 업장 (서명은 업장마다 그대로) */
export async function saveReplySettingsAction(settings: ReplySettings, applyTo?: string[]): Promise<ActionResult> {
  const { api, propertyId } = await authed();
  try {
    await api.saveReplySettings(
      propertyId,
      fromReplySettings(settings),
      applyTo?.filter((id) => id !== propertyId),
    );
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}

/* ── 공통: 결과 없는 동작 ── */
async function act(
  fn: (api: ReturnType<typeof pmsApi>, propertyId: string) => Promise<unknown>,
): Promise<ActionResult> {
  const { api, propertyId } = await authed();
  try {
    await fn(api, propertyId);
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}

const upper = <T extends string>(v: T) => v.toUpperCase() as Uppercase<T>;

/* ── 알바관리 (F5) ── */

export async function addEmployeeAction(
  input: Parameters<StaffActions["addEmployee"]>[0],
): Promise<ActionResult<{ belowMinimumWage: boolean }>> {
  const { api, propertyId } = await authed();
  try {
    const r = await api.createEmployee(propertyId, {
      name: input.name,
      phone: input.phone,
      jobRole: upper(input.role),
      // 매니저는 급여를 넣지 않는다 (API 가 그해 최저시급 시급제로 등록)
      ...(input.payType ? { payType: upper(input.payType) } : {}),
      ...(input.payAmount !== undefined ? { payAmount: input.payAmount } : {}),
      hiredDate: input.hiredDate,
    });
    return { ok: true, data: { belowMinimumWage: r.belowMinimumWage } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateEmployeeAction(staffId: string, input: Parameters<StaffActions["updateEmployee"]>[1]) {
  const { api, propertyId } = await authed();
  try {
    const r = await api.updateEmployee(propertyId, staffId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.role ? { jobRole: upper(input.role) } : {}),
      ...(input.payType ? { payType: upper(input.payType) } : {}),
      ...(input.payAmount !== undefined ? { payAmount: input.payAmount } : {}),
      ...(input.resignedDate ? { resignedDate: input.resignedDate } : {}),
    });
    return { ok: true as const, data: { belowMinimumWage: Boolean(r?.belowMinimumWage) } };
  } catch (e) {
    return fail(e);
  }
}

export async function sendContractAction(staffId: string) {
  return act((api, pid) => api.sendContract(pid, staffId));
}

export async function editAttendanceAction(input: Parameters<StaffActions["editAttendance"]>[0]) {
  return act((api, pid) =>
    api.editAttendance(pid, {
      employeeId: input.staffId,
      workDate: input.date,
      clockIn: input.clockIn,
      clockOut: input.clockOut || undefined,
      memo: input.memo || undefined,
    }),
  );
}

export async function setShiftAction(staffId: string, date: string, shift: "day" | "night" | "off") {
  return act((api, pid) => api.setShift(pid, { employeeId: staffId, workDate: date, shiftType: upper(shift) }));
}

/* ── 근무표 (근무 종류 · 월간) ── */

export async function scheduleCellsAction(items: readonly ScheduleCellInput[]) {
  return act((api, pid) =>
    api.setScheduleCells(
      pid,
      items.map((i) => ({
        employeeId: i.staffId,
        workDate: i.date,
        kindId: i.kindId,
        ...(i.note !== undefined ? { note: i.note } : {}),
      })),
    ),
  );
}

export async function saveScheduleKindAction(
  id: string | null,
  input: ScheduleKindInput,
): Promise<ActionResult<ScheduleKind>> {
  const { api, propertyId } = await authed();
  try {
    const body = fromScheduleKind(input);
    const k = id ? await api.updateShiftKind(propertyId, id, body) : await api.createShiftKind(propertyId, body);
    return { ok: true, data: toScheduleKind(k) };
  } catch (e) {
    return fail(e);
  }
}

export async function removeScheduleKindAction(id: string): Promise<ActionResult<{ archived: boolean }>> {
  const { api, propertyId } = await authed();
  try {
    const r = await api.removeShiftKind(propertyId, id);
    return { ok: true, data: { archived: r.archived } };
  } catch (e) {
    return fail(e);
  }
}

export async function scheduleMemoAction(month: string, body: string) {
  return act((api, pid) => api.setScheduleMemo(pid, month, body));
}

export async function payrollAction(month: string, step: "confirm" | "send" | "reopen") {
  return act((api, pid) => api.payroll(pid, month, step));
}

/* ── 지출관리 (F6) ── */

const toExpenseBody = (i: ExpenseInput) => ({ ...i, category: upper(i.category) });

export async function addExpenseAction(input: ExpenseInput) {
  return act((api, pid) => api.createExpense(pid, toExpenseBody(input)));
}

export async function updateExpenseAction(expenseId: string, input: ExpenseInput) {
  return act((api, pid) => api.updateExpense(pid, expenseId, toExpenseBody(input)));
}

export async function deleteExpenseAction(expenseId: string) {
  return act((api, pid) => api.deleteExpense(pid, expenseId));
}

export async function uploadReceiptAction(form: FormData) {
  const { api, propertyId } = await authed();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, message: "영수증 사진을 골라 주세요." };
  try {
    const r = await api.uploadReceipt(propertyId, file);
    return {
      ok: true as const,
      data: {
        id: r.id,
        vendor: r.reading.vendor,
        date: r.reading.date,
        amount: r.reading.amount,
        category: r.reading.category ? (r.reading.category.toLowerCase() as ExpenseInput["category"]) : null,
      },
    };
  } catch (e) {
    return fail(e);
  }
}

export async function registerReceiptAction(receiptId: string, input: ExpenseInput) {
  return act((api, pid) => api.registerReceipt(pid, receiptId, toExpenseBody(input)));
}

export async function addOrderAction(input: {
  item: string;
  qty: number;
  unit: string;
  vendor: string;
  amount: number;
  vendorId?: string;
}) {
  return act((api, pid) => api.createOrder(pid, input));
}

export async function setOrderStatusAction(
  orderId: string,
  status: "ordered" | "received" | "cancelled",
  receivedQty?: number,
) {
  return act((api, pid) => api.setOrderStatus(pid, orderId, upper(status), receivedQty));
}

/* ── 거래처 · 지급 · 고정비 ── */

export async function vendorDetailAction(vendorId: string, month: string): Promise<ActionResult<VendorDetail>> {
  const { api, propertyId } = await authed();
  try {
    return { ok: true, data: toVendorDetail(await api.vendorDetail(propertyId, vendorId, month)) };
  } catch (e) {
    return fail(e);
  }
}

const vendorBody = (v: VendorInput) => ({ ...v, category: upper(v.category), terms: toApiTerms(v.terms) });

export async function saveVendorAction(vendorId: string | null, input: VendorInput) {
  return act((api, pid) =>
    vendorId ? api.updateVendor(pid, vendorId, vendorBody(input)) : api.createVendor(pid, vendorBody(input)),
  );
}

export async function removeVendorAction(vendorId: string) {
  return act((api, pid) => api.removeVendor(pid, vendorId));
}

export async function addInvoiceAction(
  vendorId: string,
  input: { date: string; amount: number; memo?: string; checked: boolean },
) {
  return act((api, pid) => api.addInvoice(pid, vendorId, input));
}

export async function checkInvoiceAction(invoiceId: string) {
  return act((api, pid) => api.checkInvoice(pid, invoiceId));
}

export async function removeInvoiceAction(invoiceId: string) {
  return act((api, pid) => api.removeInvoice(pid, invoiceId));
}

export async function addPaymentAction(
  vendorId: string,
  input: { date: string; amount: number; method: PayMethod; memo?: string },
) {
  return act((api, pid) => api.addPayment(pid, vendorId, { ...input, method: upper(input.method) }));
}

export async function removePaymentAction(paymentId: string) {
  return act((api, pid) => api.removePayment(pid, paymentId));
}

export async function batchPayAction(date: string, items: readonly { vendorId: string; amount: number }[]) {
  return act((api, pid) => api.batchPay(pid, { date, items: [...items] }));
}

export async function saveFixedAction(fixedId: string | null, input: FixedCostInput) {
  const body = { ...input, category: upper(input.category), method: upper(input.method) };
  return act((api, pid) => (fixedId ? api.updateFixed(pid, fixedId, body) : api.createFixed(pid, body)));
}

export async function removeFixedAction(fixedId: string) {
  return act((api, pid) => api.removeFixed(pid, fixedId));
}

/* ── 설정 (F0-02 · F0-03 · F0-08 · F0-09 · F0-13) ── */

export async function savePropertyAction(input: Parameters<SettingsActions["saveProperty"]>[0]) {
  return act((api, pid) =>
    api.updateProperty(pid, {
      name: input.name,
      address: input.address,
      rooms: input.rooms,
      phone: input.phone || undefined,
      // 출근 확인 위치 — 둘 다 넘어왔을 때만 (null 이면 지우기)
      ...(input.latitude !== undefined && input.longitude !== undefined
        ? { latitude: input.latitude, longitude: input.longitude }
        : {}),
      ...(input.clockRadiusM !== undefined ? { clockRadiusM: input.clockRadiusM } : {}),
    }),
  );
}

/** 출근 QR 새로 만들기 — 예전에 인쇄한 QR 은 더 이상 안 된다 (사장님) */
export async function rotateClockQrAction() {
  return act((api, pid) => api.rotateClockQr(pid));
}

export async function inviteAction(phone: string, role: "manager" | "staff") {
  return act((api, pid) => api.invite(pid, phone, upper(role)));
}

export async function changeRoleAction(memberId: string, role: "manager" | "staff") {
  return act((api, pid) => api.changeMemberRole(pid, memberId, upper(role)));
}

/** 업장에서 빼기 — 사장님만 (API 가 확인) */
export async function removeMemberAction(memberId: string) {
  return act((api, pid) => api.removeMember(pid, memberId));
}

/** 대기 중인 초대 취소 · 다시 보내기 — forProperty: 직원·권한 화면에서 다른 업장 초대 (권한은 API 가 업장마다 확인) */
export async function cancelInviteAction(invitationId: string, forProperty?: string) {
  return act((api, pid) => api.cancelInvitation(forProperty ?? pid, invitationId));
}

export async function resendInviteAction(invitationId: string, forProperty?: string) {
  return act((api, pid) => api.resendInvitation(forProperty ?? pid, invitationId));
}

/* ── 매출장부 (F2) ── */

export async function setAdSpendAction(channel: ChannelId, month: string, amount: number) {
  return act((api, pid) => api.setAdSpend(pid, { channel: toApiChannel(channel), month, amount }));
}

/* ── 직원·권한 (F8) — 권한은 API 가 업장마다 사장님인지 확인한다 ── */

export async function assignPeopleAction(
  userId: string,
  assignments: { propertyId: string; role: "manager" | "staff" | null }[],
): Promise<ActionResult<PortfolioPeople>> {
  const { api } = await authed();
  try {
    const r = await api.assignPeople(
      userId,
      assignments.map((a) => ({ propertyId: a.propertyId, role: a.role ? upper(a.role) : null })),
    );
    return { ok: true, data: toPortfolioPeople(r) };
  } catch (e) {
    return fail(e);
  }
}

export async function invitePeopleAction(
  phone: string,
  role: "manager" | "staff",
  propertyIds: string[],
): Promise<ActionResult<{ invited: string[]; skipped: string[] }>> {
  const { api } = await authed();
  try {
    const r = await api.invitePeople(phone, upper(role), propertyIds);
    return { ok: true, data: { invited: r.invited, skipped: r.skipped } };
  } catch (e) {
    return fail(e);
  }
}

/** all: 여러 업장 통합 알림 — 내 업장 전부를 읽음으로 (없으면 지금 업장만) */
export async function readAllNotificationsAction(all?: boolean) {
  return act((api, pid) => api.readAllNotifications(all ? undefined : pid));
}

export async function readNotificationAction(id: string) {
  return act((api) => api.readNotification(id));
}

/** 금융 미리보기 "관심 있어요" — 운영팀 도입 문의로 남긴다 (신청·심사 아님) */
export async function financeInterestAction(kind: "settle" | "advance"): Promise<ActionResult> {
  const { api, propertyId } = await authed();
  try {
    const me = await api.me();
    const p = me.properties.find((x) => x.id === propertyId);
    const label = kind === "settle" ? "매출선정산" : "미래매출선지급";
    await api.createInquiry({
      type: "INTRO",
      contactName: me.name.slice(0, 30),
      phone: me.phone,
      email: me.email ?? undefined,
      propertyName: p?.name.slice(0, 60),
      propertyType: p?.type,
      rooms: p?.rooms,
      message: `[금융 미리보기] ${label} 관심 표시 — 앱 안 미리보기 화면에서 눌렀어요.`,
    });
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}

export async function setPlanAction(planId: string, enabled: boolean) {
  return act((api, pid) => api.setPlan(pid, upper(planId) as ApiPlanCode, enabled));
}

/** 개발용 PG: 실제 연동 때는 PG 결제창에서 받은 authKey 를 넘긴다 */
/** 결제 실패한 구독료를 등록된 카드로 다시 결제 */
export async function retryPaymentAction(): Promise<ActionResult<{ amount: number }>> {
  const { api, propertyId } = await authed();
  try {
    const r = await api.retryBilling(propertyId);
    return { ok: true, data: { amount: r.retried.amount } };
  } catch (e) {
    return fail(e);
  }
}

export async function registerCardAction() {
  return act((api, pid) => api.setCard(pid, `dev-${Date.now()}`));
}

/** 토스 카드 등록 창 열기 전 — 일회용 확인값을 쿠키에 두고, 창의 successUrl 에 붙일 값을 돌려준다 */
export async function startCardAuthAction(): Promise<ActionResult<{ state: string }>> {
  const s = await requireSession();
  if (!s.propertyId) return { ok: false, message: "업장을 먼저 골라 주세요." };
  const state = randomBytes(18).toString("base64url");
  (await cookies()).set(COOKIE.card, `${state}.${s.propertyId}`, cookieOptions(15 * 60));
  return { ok: true, data: { state } };
}

export async function saveNoticesAction(items: Parameters<SettingsActions["saveNotices"]>[0], applyTo?: string[]) {
  return act((api, pid) =>
    api.setNoticeSettings(
      pid,
      items.map((i) => ({ ...i, kind: upper(i.kind) })),
      applyTo?.filter((id) => id !== pid),
    ),
  );
}

/** 근로계약서 서명 — 로그인 없이 문자 링크의 토큰으로 (F5-06) */
export async function signContractAction(token: string, name: string): Promise<ActionResult<{ status: string }>> {
  try {
    const r = await (await serverApi()).signContract(token, name);
    return { ok: true, data: { status: r.status } };
  } catch (e) {
    return fail(e);
  }
}

/** 직원 본인 출근·퇴근 (F5-02) */
export async function clockAction(employeeId: string, action: "in" | "out", location?: ClockLocation) {
  return act((api, pid) => api.clock(pid, employeeId, action, location));
}

/** 직원 본인 — 위치로 안 될 때 사유와 함께 출퇴근 요청 (사장님·매니저가 승인) */
export async function clockRequestAction(type: "in" | "out", reason: string, location?: ClockLocation) {
  return act((api, pid) =>
    api.clockRequest(pid, {
      type: type === "in" ? "IN" : "OUT",
      reason,
      ...(location
        ? {
            latitude: location.latitude,
            longitude: location.longitude,
            ...(location.accuracy !== undefined ? { accuracy: Math.round(location.accuracy) } : {}),
          }
        : {}),
    }),
  );
}

/** 출퇴근 요청 승인·거절 (사장님·매니저, 거절은 사유 필수) */
export async function decideClockRequestAction(requestId: string, decision: "approve" | "reject", reason?: string) {
  return act((api, pid) => api.decideClockRequest(pid, requestId, decision, reason));
}

/** 직원 본인 — 방금 누른 퇴근 되돌리기 (퇴근 후 5분 안) */
export async function undoClockOutAction() {
  return act((api, pid) => api.undoClockOut(pid));
}

/** 근태 '이번 달 기록' — 직원 한 명의 한 달 출퇴근 (체험 모드는 예시) */
export async function staffMonthAction(staffId: string, month: string): Promise<ActionResult<StaffMonthAttendance>> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { ok: false, message: "월은 YYYY-MM 형식이에요." };
  try {
    return { ok: true, data: await (await getRepository()).getStaffMonth(staffId, month) };
  } catch (e) {
    return fail(e);
  }
}

/* ── 현장 업무 (F7) — 직원도 쓰는 동작 ── */

export async function setRoomStatusAction(roomId: string, status: RoomStatus, memo?: string) {
  return act((api, pid) => api.setRoomStatus(pid, roomId, toApiRoomStatus(status), memo));
}

export async function addRoomsAction(rooms: Parameters<OpsActions["addRooms"]>[0]) {
  return act((api, pid) => api.addRooms(pid, [...rooms]));
}

/** 평면도 사진(최대 5장) → 층·호수. 저장은 사장님이 확인한 뒤 addRoomsAction 으로 */
export async function readFloorPlanAction(form: FormData): Promise<ActionResult<FloorPlanReading>> {
  const { api, propertyId } = await authed();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, message: "평면도 사진을 골라 주세요." };
  if (files.length > 5) return { ok: false, message: "사진은 5장까지 올릴 수 있어요." };
  try {
    const r = await api.readFloorPlan(propertyId, files);
    return { ok: true, data: { engine: r.engine, rooms: r.rooms, skipped: r.skipped } };
  } catch (e) {
    return fail(e);
  }
}

/** 시연 서버 예시 평면도 — 시험 계정이 바로 눌러 볼 수 있게 */
export async function sampleFloorPlanAction(): Promise<ActionResult<FloorPlanReading & { photos: string[] }>> {
  const { api, propertyId } = await authed();
  try {
    const r = await api.floorPlanSample(propertyId);
    return { ok: true, data: { engine: r.engine, rooms: r.rooms, skipped: r.skipped, photos: r.photos } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateRoomAction(roomId: string, room: Parameters<OpsActions["updateRoom"]>[1]) {
  return act((api, pid) => api.updateRoom(pid, roomId, room));
}

export async function removeRoomAction(roomId: string) {
  return act((api, pid) => api.removeRoom(pid, roomId));
}

export async function roomLogsAction(roomId: string): Promise<ActionResult<RoomLog[]>> {
  const { api, propertyId } = await authed();
  try {
    return { ok: true, data: (await api.roomLogs(propertyId, roomId)).map(toRoomLog) };
  } catch (e) {
    return fail(e);
  }
}

export async function addNoteAction(input: Parameters<OpsActions["addNote"]>[0]) {
  return act((api, pid) =>
    api.addOpsNote(pid, {
      kind: input.kind === "notice" ? "NOTICE" : "HANDOVER",
      body: input.body,
      shift: input.shift ? upper(input.shift) : undefined,
      pinned: input.pinned,
    }),
  );
}

export async function readNoteAction(noteId: string) {
  return act((api, pid) => api.readOpsNote(pid, noteId));
}

export async function pinNoteAction(noteId: string, pinned: boolean) {
  return act((api, pid) => api.pinOpsNote(pid, noteId, pinned));
}

export async function removeNoteAction(noteId: string) {
  return act((api, pid) => api.removeOpsNote(pid, noteId));
}

/* ── 내 계정 — 혜택 알림 · 탈퇴 ── */

export async function setMarketingAction(agree: boolean): Promise<ActionResult> {
  const { api } = await authed();
  try {
    await api.setMarketing(agree);
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}

/** 탈퇴 — API 가 계정을 지우면 이 브라우저의 로그인 쿠키도 지운다 */
export async function withdrawAction(input: { confirm: string; password?: string }): Promise<ActionResult> {
  const { api } = await authed();
  try {
    await api.withdraw(input.confirm, input.password);
  } catch (e) {
    return fail(e);
  }
  const jar = await cookies();
  for (const name of Object.values(COOKIE)) jar.delete(name);
  return { ok: true, data: undefined };
}

/* ── 업장 건물 현황 (건축물대장) ── */

/** refresh: 다시 불러오기 (사장님 · 매니저). 체험 모드는 예시 건물 */
export async function buildingAction(refresh = false): Promise<ActionResult<PropertyBuilding>> {
  try {
    if (!isLiveApi) return { ok: true, data: await (await getRepository()).getBuilding() };
    const { api, propertyId } = await authed();
    return { ok: true, data: refresh ? await api.refreshBuilding(propertyId) : await api.building(propertyId) };
  } catch (e) {
    return fail(e);
  }
}
