"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AuthActions } from "@/core";
import { Logo } from "@/ui/brand";
import { cx, formatPhoneInput } from "@/shared";
import { Icon, Icon3D, Modal } from "../../components";
import { AxButton, AxTextField } from "../../components/Astryx";
import { SocialMark } from "./SocialMark";
import "./auth.css";
import "./login.css";

/**
 * 로그인 · 가입 · 비밀번호 재설정 — 화면 하나에 질문 하나 (토스 방식), 가운데 한 줄.
 * 가입: 휴대폰 번호 → 인증번호 → 이름·비밀번호·약관. 버튼 이름은 누르면 일어나는 일로 ("인증번호 받기", "가입하고 업장 등록하기").
 */
type Mode = "login" | "signup" | "reset" | "link";
type Step = "phone" | "code" | "profile";

type TermId = "service" | "privacy" | "marketing";
const TERMS: readonly { id: TermId; label: string; required: boolean }[] = [
  { id: "service", label: "서비스 이용약관", required: true },
  { id: "privacy", label: "개인정보 수집·이용", required: true },
  { id: "marketing", label: "혜택·이벤트 알림 받기", required: false },
];

/** 약관 요약 — 법무 검토 전 초안 (정식 약관 확정 시 교체) */
const TERM_DOCS: Record<TermId, { title: string; body: readonly string[] }> = {
  service: {
    title: "서비스 이용약관 (요약, 초안)",
    body: [
      "우주스테이는 숙박업 사장님이 예약 채널의 리뷰·매출·정산 정보를 한곳에서 관리하도록 돕는 서비스예요.",
      "이 계정으로 우주밸리(숙박업 창업·인수 분석)도 같이 쓸 수 있어요. 회원 정보는 우주스테이 한곳에서 관리해요.",
      "채널 계정 정보는 사장님이 동의한 범위에서 수집·연동에만 쓰고, 언제든 연결을 끊을 수 있어요.",
      "유료 서비스는 첫 달 무료 체험 뒤 사장님이 켜 둔 서비스만 매월 결제돼요. 해지하면 다음 결제일부터 청구되지 않아요.",
      "AI 답글 초안은 사장님이 확인하고 게시하는 것을 원칙으로 하며, 게시한 답글의 책임은 게시한 계정에 있어요.",
    ],
  },
  privacy: {
    title: "개인정보 수집·이용 (요약, 초안)",
    body: [
      "수집 항목: 휴대폰 번호, 이름, 이메일(선택), 업장 정보, 연동한 채널의 예약·리뷰 정보",
      "이용 목적: 회원 식별·로그인, 서비스 제공, 결제, 고객 상담",
      "보관 기간: 탈퇴할 때까지. 단, 관련 법령에 따라 결제 기록 등은 정해진 기간 동안 보관해요.",
      "동의하지 않을 수 있지만, 필수 항목에 동의하지 않으면 가입할 수 없어요.",
    ],
  },
  marketing: {
    title: "혜택·이벤트 알림 (선택, 초안)",
    body: [
      "새 기능, 할인, 이벤트 소식을 문자·알림톡·이메일로 보내 드려요.",
      "동의하지 않아도 서비스는 그대로 쓸 수 있고, 설정에서 언제든 끌 수 있어요.",
    ],
  },
};

interface LoginScreenProps {
  actions?: AuthActions;
  /** 로그인·가입 뒤 돌아갈 곳 (초대 수락 등) */
  next?: string;
  /** 위에 보일 안내 (초대 받은 경우, 체험 모드 등) */
  notice?: ReactNode;
  /** 처음 보여줄 화면 — link: 카카오·구글로 처음 들어와 휴대폰 인증할 차례 */
  initialMode?: "login" | "signup" | "link";
  /** 켜진 소셜 로그인 (API 서버에 키가 있는 것만) */
  social?: readonly string[];
  /** 소셜에서 받은 별명 — 가입 이름 칸에 미리 넣는다 */
  linkName?: string;
}

const SOCIAL_LABEL: Record<string, string> = {
  kakao: "카카오로 계속하기",
  google: "Google로 계속하기",
  naver: "네이버로 계속하기",
};

/** 주소의 ?next= — 앱 안 경로만 */
const nextFromUrl = () => {
  const v = new URLSearchParams(window.location.search).get("next");
  return v && v.startsWith("/app") && !v.startsWith("//") ? v : undefined;
};

/** 로그인 PC 왼쪽에 보이는 우주스테이 기능 — 구독 화면의 상품 설명과 같은 말 (숫자 없음) */
const BRAND_FEATURES = [
  { icon: "speech_balloon", title: "AI 리뷰 자동답변", desc: "채널 리뷰를 한곳에 모으고 답글 초안을 미리 써 둬요" },
  { icon: "chart_increasing", title: "디지털매출장부", desc: "예약·수수료·광고비·정산을 한 장부로" },
  { icon: "busts_in_silhouette", title: "알바관리", desc: "출퇴근, 교대 스케줄, 급여, 근로계약서까지" },
  { icon: "credit_card", title: "지출관리", desc: "영수증을 올리면 항목별로 모아 매출과 함께 봐요" },
];

export function LoginScreen({
  actions,
  next: nextProp,
  notice,
  initialMode = "login",
  social = [],
  linkName,
}: LoginScreenProps) {
  const router = useRouter();
  const target = () => nextProp ?? nextFromUrl();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>("phone");
  const [left, setLeft] = useState(180);
  const [agreed, setAgreed] = useState<TermId[]>([]);
  const [viewTerm, setViewTerm] = useState<TermId | null>(null);
  const [form, setForm] = useState({
    phone: "",
    password: "",
    code: "",
    name: linkName ?? "",
    email: "",
    newPassword: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [showPw, setShowPw] = useState(false);
  const set = (k: keyof typeof form) => (v: string) =>
    setForm((f) => ({
      ...f,
      [k]: k === "phone" ? formatPhoneInput(v) : k === "code" ? v.replace(/\D/g, "").slice(0, 6) : v,
    }));

  const passwordInput = (
    k: "password" | "newPassword",
    label: string,
    autoComplete: "current-password" | "new-password",
    hint?: string,
  ) => (
    <AxTextField
      label={label}
      hint={hint}
      type={showPw ? "text" : "password"}
      placeholder={k === "password" ? "비밀번호" : "영문·숫자 포함 8자 이상"}
      autoComplete={autoComplete}
      value={form[k]}
      onChange={set(k)}
      end={
        <button
          type="button"
          className="au-pw__toggle"
          onClick={() => setShowPw((v) => !v)}
          aria-pressed={showPw}
          aria-label={showPw ? "비밀번호 숨기기" : "비밀번호 보기"}
        >
          {showPw ? "숨기기" : "보기"}
        </button>
      }
    />
  );

  const run = (fn: () => Promise<{ ok: true; data: { next: string } } | { ok: false; message: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.ok) router.push(r.data.next);
      else setError(r.message);
    });

  useEffect(() => {
    if (step !== "code") return;
    const t = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [step]);

  const go = (m: Mode) => {
    setMode(m);
    setStep("phone");
    setError(null);
    setDevCode(null);
    setShowPw(false);
    setForm((f) => ({ ...f, code: "", newPassword: "" }));
  };

  const requiredOk = TERMS.filter((t) => t.required).every((t) => agreed.includes(t.id));
  const allOn = agreed.length === TERMS.length;
  const toggle = (id: TermId) => setAgreed((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  /** 인증번호 보내기 — 성공하면 인증번호 단계로 */
  const sendCode = () =>
    start(async () => {
      setError(null);
      if (!form.phone.trim()) return setError("휴대폰 번호를 입력해 주세요.");
      if (actions) {
        const r = await actions.sendCode(form.phone, mode === "reset" ? "reset" : mode === "link" ? "link" : "signup");
        if (!r.ok) return setError(r.message);
        setDevCode(r.data.devCode ?? null);
      }
      setForm((f) => ({ ...f, code: "" }));
      setLeft(180);
      setStep("code");
    });

  const timer = (
    <span className={cx("au-code__timer num", left === 0 && "is-over")} aria-label={`남은 시간 ${left}초`}>
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </span>
  );

  const errorLine = error && (
    <p className="pm-error" role="alert" id="au-error">
      {error}
    </p>
  );

  /** 단계 머리 — 뒤로 가기 + 큰 질문 + 한 줄 설명 */
  const head = (title: string, desc?: string, back?: () => void) => (
    <header className="lg4-head">
      {back && (
        <button type="button" className="lg4-back" onClick={back}>
          <Icon name="chevronLeft" size={20} />
          이전
        </button>
      )}
      <h1 className="lg4-title">{title}</h1>
      {desc && <p className="lg4-desc">{desc}</p>}
    </header>
  );

  /** 휴대폰 번호 → 인증번호 (가입 · 비밀번호 재설정 공통) */
  const phoneSteps = (backToLogin: () => void, codeNext: () => void) =>
    step === "phone" ? (
      <form
        className="lg4-form"
        onSubmit={(e) => {
          e.preventDefault();
          sendCode();
        }}
      >
        {head(
          mode === "reset" ? "가입한 휴대폰 번호를 알려 주세요" : "휴대폰 번호를 알려 주세요",
          mode === "reset"
            ? "문자로 인증하면 새 비밀번호를 정할 수 있어요."
            : mode === "link"
              ? "처음 한 번만 인증하면 돼요. 이 번호로 가입한 계정이 있으면 거기에 연결해요."
              : "이 번호가 아이디가 돼요. 한 번호로 한 계정만 만들 수 있어요.",
          backToLogin,
        )}
        <AxTextField
          label="휴대폰 번호"
          type="tel"
          inputMode="tel"
          placeholder="010-0000-0000"
          autoComplete="tel"
          autoFocus
          value={form.phone}
          onChange={set("phone")}
        />
        {errorLine}
        <div className="lg4-cta">
          <AxButton variant="navy" type="submit" className="lg4-submit" loading={pending}>
            인증번호 받기
          </AxButton>
        </div>
      </form>
    ) : (
      <form
        className="lg4-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (form.code.length !== 6) return setError("문자로 받은 6자리를 모두 입력해 주세요.");
          setError(null);
          codeNext();
        }}
      >
        {head("문자로 받은 6자리를 입력해 주세요", `${form.phone} 번호로 보냈어요.`, () => {
          setStep("phone");
          setError(null);
        })}
        <AxTextField
          label="인증번호"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          autoFocus
          value={form.code}
          onChange={set("code")}
          end={timer}
        />
        {left === 0 && <p className="lg4-note">시간이 지났어요. 다시 받아 주세요.</p>}
        {devCode && <p className="pm-devhint">개발 서버 인증번호: {devCode}</p>}
        {errorLine}
        <div className="lg4-cta">
          <AxButton variant="navy" type="submit" className="lg4-submit">
            다음
          </AxButton>
          <AxButton variant="quiet" onClick={sendCode} disabled={pending}>
            인증번호 다시 받기
          </AxButton>
        </div>
      </form>
    );

  /** 약관 동의 (가입 · 소셜 연결 공통) */
  const terms = (
    <div className="au-terms lg4-terms" role="group" aria-label="약관 동의">
      <div className="au-terms__row">
        <label className="au-terms__all">
          <input type="checkbox" checked={allOn} onChange={() => setAgreed(allOn ? [] : TERMS.map((t) => t.id))} />
          전체 동의
        </label>
      </div>
      {TERMS.map((t) => (
        <div key={t.id} className="au-terms__row">
          <label>
            <input type="checkbox" checked={agreed.includes(t.id)} onChange={() => toggle(t.id)} />
            <span>
              <em className={t.required ? "is-req" : undefined}>{t.required ? "(필수)" : "(선택)"}</em> {t.label}
            </span>
          </label>
          <button
            type="button"
            className="au-terms__view"
            onClick={() => setViewTerm(t.id)}
            aria-label={`${t.label} 보기`}
          >
            보기
          </button>
        </div>
      ))}
    </div>
  );

  /** 카카오·구글 — 우주밸리와 같은 계정 */
  const socialButtons = social.length > 0 && (
    <div className="lg4-social" aria-label="간편 로그인">
      <p className="lg4-social__or">
        <span>또는</span>
      </p>
      {social.map((p) => (
        <a
          key={p}
          className={cx("lg4-social__btn", `lg4-social__btn--${p}`)}
          href={`/app/oauth/${p}/start`}
          onClick={(e) => {
            // 돌아갈 곳(?next=)은 누를 때 주소창에서 읽는다 — 서버 그림에는 window 가 없다
            const n = target();
            if (n) e.currentTarget.href = `/app/oauth/${p}/start?next=${encodeURIComponent(n)}`;
          }}
        >
          <SocialMark provider={p} className="lg4-social__mark" />
          {SOCIAL_LABEL[p] ?? p}
        </a>
      ))}
      <p className="lg4-social__note">우주밸리와 같은 계정이에요. 한 번 가입하면 두 서비스 모두 쓸 수 있어요.</p>
    </div>
  );

  let screen: ReactNode;
  if (mode === "login") {
    screen = (
      <form
        className="lg4-form lg4-form--login"
        onSubmit={(e) => {
          e.preventDefault();
          setDone(null);
          if (actions) run(() => actions.login(form.phone, form.password, target()));
          else router.push(target() ?? "/app/overview");
        }}
      >
        {head("휴대폰 번호로 로그인해 주세요", "사장님, 매니저, 직원 모두 여기서 들어와요.")}
        {done && (
          <p className="au-done" role="status">
            {done}
          </p>
        )}
        <AxTextField
          label="휴대폰 번호"
          type="tel"
          inputMode="tel"
          placeholder="010-0000-0000"
          autoComplete="tel"
          value={form.phone}
          onChange={set("phone")}
        />
        {passwordInput("password", "비밀번호", "current-password")}
        {errorLine}
        <div className="lg4-cta">
          <AxButton variant="brand" type="submit" className="lg4-submit" loading={pending}>
            로그인하기
          </AxButton>
        </div>
        <nav className="lg4-links" aria-label="다른 방법">
          <button type="button" onClick={() => go("reset")}>
            비밀번호를 잊었어요
          </button>
          <button type="button" onClick={() => go("signup")}>
            처음이에요, 가입할게요
          </button>
        </nav>
        {socialButtons}
      </form>
    );
  } else if (mode === "reset") {
    screen =
      step !== "profile" ? (
        phoneSteps(
          () => go("login"),
          () => setStep("profile"),
        )
      ) : (
        <form
          className="lg4-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (form.newPassword.length < 8) return setError("새 비밀번호를 8자 이상으로 입력해 주세요.");
            start(async () => {
              setError(null);
              if (actions) {
                const r = await actions.resetPassword(form.phone, form.code, form.newPassword);
                if (!r.ok) return setError(r.message);
              }
              go("login");
              setDone("비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.");
            });
          }}
        >
          {head("새 비밀번호를 정해 주세요", "영문과 숫자를 섞어 8자 이상이면 돼요.", () => setStep("code"))}
          {passwordInput("newPassword", "새 비밀번호", "new-password")}
          {errorLine}
          <div className="lg4-cta">
            <AxButton variant="navy" type="submit" className="lg4-submit" loading={pending}>
              비밀번호 바꾸기
            </AxButton>
          </div>
        </form>
      );
  } else if (mode === "link") {
    screen =
      step !== "profile" ? (
        phoneSteps(
          () => go("login"),
          () => setStep("profile"),
        )
      ) : (
        <form
          className="lg4-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!actions?.linkSocial) return router.push(target() ?? "/app");
            const link = actions.linkSocial;
            run(() =>
              link(
                { phone: form.phone, code: form.code, name: form.name, marketing: agreed.includes("marketing") },
                target(),
              ),
            );
          }}
        >
          {head("이름을 확인해 주세요", "이 번호로 가입한 계정이 있으면 이름은 그대로 두고 연결만 해요.", () =>
            setStep("code"),
          )}
          <AxTextField
            label="이름"
            placeholder="이름"
            autoComplete="name"
            autoFocus
            value={form.name}
            onChange={set("name")}
          />
          {terms}
          {errorLine}
          <div className="lg4-cta">
            <AxButton variant="brand" type="submit" disabled={!requiredOk} loading={pending} className="lg4-submit">
              연결하고 시작하기
            </AxButton>
            {!requiredOk && <p className="au-submit-hint">필수 약관에 동의하면 시작할 수 있어요.</p>}
          </div>
        </form>
      );
  } else {
    screen =
      step !== "profile" ? (
        <>
          {phoneSteps(
            () => go("login"),
            () => setStep("profile"),
          )}
          {step === "phone" && socialButtons}
        </>
      ) : (
        <form
          className="lg4-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!actions) return router.push(target() ?? "/app/onboarding");
            run(() =>
              actions.signup(
                {
                  phone: form.phone,
                  code: form.code,
                  name: form.name,
                  email: form.email,
                  password: form.newPassword,
                  marketing: agreed.includes("marketing"),
                },
                target(),
              ),
            );
          }}
        >
          {head("이름과 비밀번호를 정해 주세요", undefined, () => setStep("code"))}
          <AxTextField
            label="이름"
            placeholder="이름"
            autoComplete="name"
            autoFocus
            value={form.name}
            onChange={set("name")}
          />
          {passwordInput("newPassword", "비밀번호", "new-password", "영문·숫자 포함 8자 이상")}
          <AxTextField
            label="이메일 (선택)"
            type="email"
            placeholder="영수증·세금계산서 받을 주소"
            autoComplete="email"
            value={form.email}
            onChange={set("email")}
          />

          {terms}

          {errorLine}
          <div className="lg4-cta">
            <AxButton variant="brand" type="submit" disabled={!requiredOk} loading={pending} className="lg4-submit">
              {nextProp ? "가입하고 계속하기" : "가입하고 업장 등록하기"}
            </AxButton>
            {!requiredOk && <p className="au-submit-hint">필수 약관에 동의하면 가입할 수 있어요.</p>}
          </div>
        </form>
      );
  }

  return (
    <div className="lg4">
      {/* PC 왼쪽 — 랜딩과 같은 복숭아빛 궤도 배경 위에 우주스테이가 하는 일 (휴대폰에서는 숨김) */}
      <aside className="lg4-brand">
        <Link href="/" className="lg4-brand__logo" aria-label="우주스테이 소개로">
          <Logo className="lg4-logo" />
        </Link>
        <div className="lg4-brand__body">
          <p className="lg4-brand__tag">HOSPITALITY BUSINESS OS</p>
          <p className="lg4-brand__title">
            숙박업 운영을
            <br />한 화면에서.
          </p>
          <p className="lg4-brand__lead">채널마다 흩어진 리뷰·예약·정산부터 알바와 지출까지 모아 봐요.</p>
          <ul className="lg4-brand__list">
            {BRAND_FEATURES.map((f) => (
              <li key={f.title}>
                <Icon3D name={f.icon} size={36} />
                <span>
                  <strong>{f.title}</strong>
                  <small>{f.desc}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="lg4-pane">
        <header className="lg4-top">
          <Link href="/" aria-label="우주스테이 소개로">
            <Logo className="lg4-logo" />
          </Link>
        </header>

        <main className="lg4-main">
          <div className="lg4-card">
            {notice && <div className="lg4-notice">{notice}</div>}
            {screen}
          </div>
        </main>

        <footer className="lg4-legal">
          <Link href="/">우주스테이 소개</Link>
          <button type="button" onClick={() => setViewTerm("service")}>
            이용약관
          </button>
          <button type="button" onClick={() => setViewTerm("privacy")}>
            개인정보 처리방침
          </button>
        </footer>
      </div>

      {viewTerm && (
        <Modal
          title={TERM_DOCS[viewTerm].title}
          desc="정식 약관을 다듬는 중이라 요약본을 먼저 보여드려요."
          onClose={() => setViewTerm(null)}
          footer={
            <AxButton variant="navy" onClick={() => setViewTerm(null)}>
              확인
            </AxButton>
          }
        >
          <div className="au-terms-doc">
            <ol>
              {TERM_DOCS[viewTerm].body.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
          </div>
        </Modal>
      )}
    </div>
  );
}
