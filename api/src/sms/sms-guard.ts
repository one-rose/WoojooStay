import { Logger } from '@nestjs/common';
import { Errors } from '../common/errors/app-error.js';
import { kstDate } from '../common/utils/dates.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { KakaoMessage } from './kakao-templates.js';
import { ConsoleSmsSender, SmsSender, SolapiSmsSender } from './sms-sender.js';

/** 전체 한도의 이 비율을 넘으면 인증번호만 보낸다 */
export const SMS_RESERVE_RATIO = 0.8;

/** 오늘 보낸 수 · 한도 · 인증번호만 남은 상태인지 */
export async function smsUsageToday(prisma: PrismaService, limit: number) {
  const dayStart = new Date(`${kstDate()}T00:00:00+09:00`);
  const sent = await prisma.smsMessage.count({ where: { createdAt: { gte: dayStart }, status: { not: 'BLOCKED' } } });
  const blocked = await prisma.smsMessage.count({ where: { createdAt: { gte: dayStart }, status: 'BLOCKED' } });
  return { sent, blocked, limit, reserveFrom: Math.floor(limit * SMS_RESERVE_RATIO) };
}

/**
 * 모든 문자 앞에 서는 문지기 — 보낸 기록을 남기고(번호는 끝 4자리만), 서비스 전체 하루 한도를 지킨다.
 * 인증번호(VERIFY)는 로그인이 막히지 않게 마지막까지 남겨 둔다.
 */
export class GuardedSmsSender extends SmsSender {
  private readonly logger = new Logger('SmsGuard');
  private warnedDay = '';

  constructor(
    readonly inner: SmsSender,
    private readonly prisma: PrismaService,
    private readonly limit: () => number,
  ) {
    super();
  }

  private channel(kakao?: KakaoMessage): string {
    if (this.inner instanceof ConsoleSmsSender) return 'LOG';
    if (kakao && this.inner instanceof SolapiSmsSender && this.inner.kakaoReady(kakao.kind)) return 'ATA';
    return 'SMS';
  }

  async send(phone: string, text: string, kakao?: KakaoMessage): Promise<void> {
    const kind = kakao?.kind ?? 'ALERT';
    const base = { kind, channel: this.channel(kakao), phoneTail: phone.replace(/\D/g, '').slice(-4) };
    const { sent, limit, reserveFrom } = await smsUsageToday(this.prisma, this.limit());
    const cap = kind === 'VERIFY' ? limit : reserveFrom;
    if (sent >= cap) {
      await this.prisma.smsMessage.create({ data: { ...base, status: 'BLOCKED' } });
      this.warnOnce(`문자 하루 한도에 걸렸어요 (${sent}/${limit}) — ${kind} 를 보내지 않았어요`);
      throw Errors.smsServiceDailyLimit();
    }
    if (sent + 1 >= reserveFrom)
      this.warnOnce(`문자가 하루 한도의 80%를 넘었어요 (${sent + 1}/${limit}) — 인증번호만 보내요`);
    try {
      await this.inner.send(phone, text, kakao);
      await this.prisma.smsMessage.create({ data: { ...base, status: 'SENT' } });
    } catch (e) {
      const error = (e as Error).message.slice(0, 300);
      await this.prisma.smsMessage.create({ data: { ...base, status: 'FAILED', error } }).catch(() => undefined);
      throw e;
    }
  }

  private warnOnce(msg: string) {
    const day = kstDate();
    if (this.warnedDay === day) return;
    this.warnedDay = day;
    this.logger.warn(msg);
  }
}
