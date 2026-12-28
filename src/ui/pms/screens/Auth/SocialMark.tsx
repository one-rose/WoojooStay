/** 간편 로그인 버튼의 회사 로고 — 각 회사 버튼 안내(카카오 말풍선 · 구글 G · 네이버 N)대로 */
export function SocialMark({ provider, className }: { provider: string; className?: string }) {
  if (provider === "kakao")
    return (
      <svg className={className} viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
        <path
          fill="#000"
          d="M9 1.5C4.58 1.5 1 4.31 1 7.78c0 2.24 1.5 4.2 3.75 5.31-.16.58-.59 2.12-.68 2.45-.1.41.15.4.32.29.13-.09 2.08-1.41 2.92-1.98.55.08 1.11.12 1.69.12 4.42 0 8-2.81 8-6.28S13.42 1.5 9 1.5z"
        />
      </svg>
    );
  if (provider === "google")
    return (
      <svg className={className} viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
        />
        <path
          fill="#34A853"
          d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"
        />
        <path
          fill="#FBBC05"
          d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"
        />
        <path
          fill="#EA4335"
          d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"
        />
      </svg>
    );
  if (provider === "naver")
    return (
      <svg className={className} viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">
        <path fill="#fff" d="M12.17 9.63 L5.63 0 L0 0 L0 18 L5.83 18 L5.83 8.37 L12.37 18 L18 18 L18 0 L12.17 0 Z" />
      </svg>
    );
  return null;
}
