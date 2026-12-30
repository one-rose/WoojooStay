/**
 * 카카오 알림톡 템플릿 — 카카오 심사에 올리는 글과 문자로 보낼 글을 한곳에서 만든다.
 * 알림톡이 안 되면(키·템플릿 없음, 카카오톡 없음) 같은 글이 문자로 나간다.
 * ⚠ 여기 글을 바꾸면 카카오 템플릿도 다시 심사받아야 한다 (글자 하나라도 다르면 발송 실패).
 * 주소(web)도 글에 들어가므로 도메인을 바꾸면 다시 심사.
 */
export type KakaoKind = 'VERIFY' | 'INVITE' | 'CONTRACT' | 'PAYROLL';

export interface KakaoMessage {
  kind: KakaoKind;
  /** 변수 이름(#{이름} 의 이름) → 값 */
  vars: Record<string, string>;
}

/** 템플릿 원문 — #{변수} 자리에 값이 들어간다 */
export function kakaoTemplate(kind: KakaoKind, web: string): string {
  switch (kind) {
    case 'VERIFY':
      return '[우주스테이] 인증번호 #{인증번호} (3분 안에 입력해 주세요)';
    case 'INVITE':
      return `[우주스테이] #{업장}에서 초대했어요. 7일 안에 가입해 주세요: ${web}/app/invite?token=#{토큰}`;
    case 'CONTRACT':
      return `[우주스테이] #{업장} 근로계약서가 도착했어요. #{기한}일 안에 확인하고 서명해 주세요. ${web}/app/contract/#{토큰}\n우주스테이 앱에서 출퇴근: ${web}/app/login`;
    case 'PAYROLL':
      return '[우주스테이] #{업장} #{월} 급여명세: 근무 #{시간}시간, 지급 #{지급}원 (기본 #{기본} · 야간 #{야간} · 주휴 #{주휴})';
  }
}

/** 문자로 보낼 글 + 알림톡 정보 */
export function kakaoText(kind: KakaoKind, vars: Record<string, string>, web: string) {
  const text = kakaoTemplate(kind, web).replace(/#\{([^}]+)\}/g, (_, k: string) => {
    if (!(k in vars)) throw new Error(`알림톡 변수 없음: ${kind}.${k}`);
    return vars[k];
  });
  return { text, kakao: { kind, vars } satisfies KakaoMessage };
}
