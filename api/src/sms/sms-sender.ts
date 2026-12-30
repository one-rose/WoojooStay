import { createHmac, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { KakaoKind, KakaoMessage } from './kakao-templates.js';

/**
 * 문자 발송 — 업체별 구현을 바꿔 끼운다.
 * kakao 가 있으면 알림톡을 먼저 시도한다 (솔라피에 채널·템플릿이 설정된 경우만). 안 되면 text 를 문자로.
 */
export abstract class SmsSender {
  abstract send(phone: string, text: string, kakao?: KakaoMessage): Promise<void>;
}

/** 개발용: 문자를 보내지 않고 로그에만 남긴다. 테스트에서 마지막 문자를 읽을 수 있다. */
@Injectable()
export class ConsoleSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');
  readonly outbox: { phone: string; text: string; kakao?: KakaoMessage }[] = [];

  async send(phone: string, text: string, kakao?: KakaoMessage): Promise<void> {
    this.outbox.push({ phone, text, kakao });
    this.logger.log(`[${phone}] ${text}`);
  }

  lastTo(phone: string): string | undefined {
    return [...this.outbox].reverse().find((m) => m.phone === phone)?.text;
  }
}

/**
 * 알리고 문자 (https://smartsms.aligo.in) — 90바이트 넘으면 LMS 로 보낸다.
 * 알리고는 등록한 발신번호와 등록한 서버 IP 에서만 발송된다.
 */
export class AligoSmsSender extends SmsSender {
  private readonly logger = new Logger('AligoSms');

  constructor(
    private readonly cfg: { apiKey: string; userId: string; sender: string; testMode?: boolean },
    private readonly endpoint = 'https://apis.aligo.in/send/',
  ) {
    super();
  }

  async send(phone: string, text: string): Promise<void> {
    const form = new URLSearchParams({
      key: this.cfg.apiKey,
      user_id: this.cfg.userId,
      sender: this.cfg.sender.replace(/\D/g, ''),
      receiver: phone.replace(/\D/g, ''),
      msg: text,
      msg_type: Buffer.byteLength(text, 'utf8') > 90 ? 'LMS' : 'SMS',
      ...(this.cfg.testMode ? { testmode_yn: 'Y' } : {}),
    });
    const res = await fetch(this.endpoint, { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) });
    const body = (await res.json().catch(() => ({}))) as { result_code?: string | number; message?: string };
    if (Number(body.result_code) !== 1) {
      this.logger.error(`문자 발송 실패 [${phone}] ${body.result_code} ${body.message ?? res.status}`);
      throw new Error(`문자 발송 실패: ${body.message ?? res.status}`);
    }
  }
}

/**
 * 솔라피 문자 (https://solapi.com) — 90바이트 넘으면 솔라피가 알아서 LMS 로 보낸다.
 * 인증: HMAC-SHA256(시크릿, 날짜+솔트). 발신번호는 솔라피에 미리 등록한 번호만 된다.
 */
export class SolapiSmsSender extends SmsSender {
  private readonly logger = new Logger('SolapiSms');

  constructor(
    private readonly cfg: {
      apiKey: string;
      apiSecret: string;
      sender: string;
      /** 카카오 채널 연결 id (솔라피 pfId) — 없으면 알림톡 안 씀 */
      pfId?: string;
      /** 심사 통과한 템플릿 id — 없는 종류는 문자로 */
      templates?: Partial<Record<KakaoKind, string>>;
    },
    private readonly endpoint = 'https://api.solapi.com/messages/v4/send',
  ) {
    super();
  }

  /** 이 종류를 알림톡으로 보낼 수 있나 */
  kakaoReady(kind: KakaoKind): boolean {
    return Boolean(this.cfg.pfId && this.cfg.templates?.[kind]);
  }

  authHeader(date = new Date().toISOString(), salt = randomBytes(16).toString('hex')): string {
    const signature = createHmac('sha256', this.cfg.apiSecret)
      .update(date + salt)
      .digest('hex');
    return `HMAC-SHA256 apiKey=${this.cfg.apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
  }

  /** 보낼 메시지 — 알림톡이면 템플릿 id·변수, 실패 시 솔라피가 템플릿 글을 문자로 대신 보낸다 (from 필요) */
  message(phone: string, text: string, kakao?: KakaoMessage) {
    const to = phone.replace(/\D/g, '');
    const from = this.cfg.sender.replace(/\D/g, '');
    if (kakao && this.kakaoReady(kakao.kind)) {
      return {
        to,
        from,
        type: 'ATA',
        kakaoOptions: {
          pfId: this.cfg.pfId,
          templateId: this.cfg.templates![kakao.kind],
          variables: Object.fromEntries(Object.entries(kakao.vars).map(([k, v]) => [`#{${k}}`, v])),
          disableSms: false,
        },
      };
    }
    return { to, from, text };
  }

  async send(phone: string, text: string, kakao?: KakaoMessage): Promise<void> {
    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: this.authHeader() },
      body: JSON.stringify({ message: this.message(phone, text, kakao) }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      statusCode?: string;
      statusMessage?: string;
      errorCode?: string;
      errorMessage?: string;
    };
    // 접수 성공은 statusCode 2000, 실패는 HTTP 4xx + errorCode
    if (!res.ok || (body.statusCode && body.statusCode !== '2000')) {
      const why = body.errorMessage ?? body.statusMessage ?? String(res.status);
      this.logger.error(`문자 발송 실패 [${phone}] ${body.errorCode ?? body.statusCode ?? res.status} ${why}`);
      throw new Error(`문자 발송 실패: ${why}`);
    }
  }
}
