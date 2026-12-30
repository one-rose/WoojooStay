import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcryptjs';
import { exposeDevSecrets, type Env } from '../config/env.js';
import { Errors } from '../common/errors/app-error.js';
import { safeEqual, sha256, sixDigitCode } from '../common/utils/crypto.js';
import { dateOnly, kstDate } from '../common/utils/dates.js';
import { pilotInfo } from '../common/utils/pilot.js';
import { clockSettings } from '../staff/clock-presence.js';
import { EventsService } from '../events/events.service.js';
import { SocialProvider, VerificationPurpose } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { kakaoText } from '../sms/kakao-templates.js';
import { SmsSender } from '../sms/sms-sender.js';
import type { LoginDto, ResetPasswordDto, SignupDto, SocialCodeDto, SocialLinkDto } from './dto/auth.dto.js';
import { SocialAuth, type SocialProviderId } from './social.js';
import { TokensService } from './tokens.service.js';

const CODE_TTL_SEC = 180;
const MAX_ATTEMPTS = 5;
/** 같은 번호·같은 목적으로 다시 받기까지 (초) */
export const SMS_COOLDOWN_SEC = 60;
/** 같은 번호·같은 목적으로 하루(한국 날짜)에 받을 수 있는 횟수 */
export const SMS_DAILY_LIMIT = 10;
const PURPOSE = {
  signup: VerificationPurpose.SIGNUP,
  reset: VerificationPurpose.RESET_PASSWORD,
  link: VerificationPurpose.SOCIAL_LINK,
} as const;
type Purpose = keyof typeof PURPOSE;
const PROVIDER = { kakao: SocialProvider.KAKAO, naver: SocialProvider.NAVER, google: SocialProvider.GOOGLE } as const;

/** 비밀번호를 이만큼 연달아 틀리면 잠근다 */
const USER_LOCK_AFTER = 10;
const LOCK_MINUTES = 15;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsSender,
    private readonly tokens: TokensService,
    private readonly config: ConfigService<Env, true>,
    private readonly events: EventsService,
    private readonly social: SocialAuth,
  ) {}

  /** F0-01 인증번호 발송 (3분 유효) */
  async sendCode(phone: string, purpose: Purpose) {
    const exists = await this.prisma.user.findUnique({ where: { phone } });
    if (purpose === 'signup' && exists) throw Errors.phoneTaken();
    // 재설정은 가입 여부를 알려주지 않는다 (번호 수집 방지) — 없는 번호면 조용히 끝냄
    // 소셜 붙이기(link)는 있는 번호면 그 계정에, 없으면 새 계정 — 항상 보낸다
    const code = sixDigitCode();
    const send = purpose !== 'reset' || exists;
    if (send) {
      // 문자 폭탄·요금 남용 방지 — 번호·목적별로 1분에 한 번, 하루 10번 (동시에 눌러도 한 번만 통과)
      await this.prisma.withLock(`sms:${phone}:${purpose}`, async () => {
        await this.checkSmsQuota(phone, PURPOSE[purpose]);
        await this.prisma.phoneVerification.create({
          data: {
            phone,
            purpose: PURPOSE[purpose],
            codeHash: sha256(code),
            expiresAt: new Date(Date.now() + CODE_TTL_SEC * 1000),
          },
        });
      });
      const msg = kakaoText('VERIFY', { 인증번호: code }, '');
      await this.sms.send(phone, msg.text, msg.kakao);
    }
    const dev = exposeDevSecrets(this.config.get('NODE_ENV', { infer: true }));
    return { expiresIn: CODE_TTL_SEC, ...(dev && send ? { devCode: code } : {}) };
  }

  private async checkSmsQuota(phone: string, purpose: VerificationPurpose, now = new Date()) {
    const last = await this.prisma.phoneVerification.findFirst({
      where: { phone, purpose },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const since = last ? now.getTime() - last.createdAt.getTime() : Infinity;
    if (since < SMS_COOLDOWN_SEC * 1000) {
      throw Errors.smsCooldown(Math.max(1, Math.ceil((SMS_COOLDOWN_SEC * 1000 - since) / 1000)));
    }
    const dayStart = new Date(`${kstDate(now)}T00:00:00+09:00`);
    const today = await this.prisma.phoneVerification.count({
      where: { phone, purpose, createdAt: { gte: dayStart } },
    });
    if (today >= SMS_DAILY_LIMIT) throw Errors.smsDailyLimit();
  }

  async verifyCode(phone: string, purpose: Purpose, code: string) {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { phone, purpose: PURPOSE[purpose], verifiedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) throw Errors.codeInvalid();
    if (row.expiresAt < new Date()) throw Errors.codeExpired();
    if (row.attempts >= MAX_ATTEMPTS) throw Errors.tooManyAttempts();
    if (!safeEqual(row.codeHash, sha256(code))) {
      await this.prisma.phoneVerification.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
      throw Errors.codeInvalid();
    }
    await this.prisma.phoneVerification.update({ where: { id: row.id }, data: { verifiedAt: new Date() } });
    return { verificationToken: await this.tokens.signVerification(phone, purpose) };
  }

  /** F0-01 가입 + F0-17 약관 동의 */
  async signup(dto: SignupDto) {
    const phone = await this.tokens.readVerification(dto.verificationToken, 'signup');
    if (!dto.agreements.terms || !dto.agreements.privacy) throw Errors.termsRequired();
    if (await this.prisma.user.findUnique({ where: { phone } })) throw Errors.phoneTaken();
    const now = new Date();
    const user = await this.prisma.user.create({
      data: {
        phone,
        name: dto.name.trim(),
        email: dto.email,
        passwordHash: await bcrypt.hash(dto.password, 10),
        termsAgreedAt: now,
        privacyAgreedAt: now,
        marketingAgreedAt: dto.agreements.marketing ? now : null,
      },
    });
    await this.linkEmployeeRecords(user);
    await this.tokens.touchLogin(user.id, true);
    return { user: this.publicUser(user), ...(await this.tokens.issue(user)) };
  }

  /**
   * 사장님이 직원 명단에 내 번호를 먼저 넣어 뒀으면 (재직 중 — 퇴사일 없음 또는 오늘 이후)
   * 그 업장 직원(STAFF)으로 넣고 직원 기록과 연결한다. 이미 구성원이면 권한은 그대로 둔다.
   * 이미 연결된 기록은 건드리지 않는다 — 사장님이 업장에서 뺀 계정이 다음 로그인 때 다시 들어오지 않게.
   */
  private async linkEmployeeRecords(user: { id: string; phone: string }) {
    const rows = await this.prisma.employee.findMany({
      where: {
        phone: user.phone,
        OR: [{ resignedAt: null }, { resignedAt: { gte: dateOnly(kstDate()) } }],
        userId: null,
      },
      select: { id: true, propertyId: true },
    });
    if (rows.length === 0) return;
    await this.prisma.$transaction([
      this.prisma.membership.createMany({
        data: [...new Set(rows.map((r) => r.propertyId))].map((propertyId) => ({
          userId: user.id,
          propertyId,
          role: 'STAFF' as const,
        })),
        skipDuplicates: true,
      }),
      this.prisma.employee.updateMany({
        where: { id: { in: rows.map((r) => r.id) }, userId: null },
        data: { userId: user.id },
      }),
    ]);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    // 번호가 없어도 같은 시간이 걸리도록 비교는 항상 한다
    const ok = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv',
    );
    if (user?.lockedUntil && user.lockedUntil > new Date()) throw Errors.loginLocked();
    // 소셜로만 가입한 계정(비밀번호 없음)도 같은 안내 — 비밀번호 찾기로 만들 수 있다
    if (!user || !user.passwordHash || !ok) {
      if (user) await this.countFailedLogin(user.id);
      throw Errors.badCredentials();
    }
    if (user.failedLogins > 0 || user.lockedUntil)
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    await this.linkEmployeeRecords(user);
    await this.tokens.touchLogin(user.id, true);
    return { user: this.publicUser(user), ...(await this.tokens.issue(user)) };
  }

  /** 비밀번호를 10번 연달아 틀리면 15분 잠근다 — 여러 곳에서 나눠 시도하는 대입 공격 막기 (IP 제한과 별개) */
  private async countFailedLogin(userId: string) {
    const u = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    if (u.failedLogins >= USER_LOCK_AFTER)
      await this.prisma.user.update({
        where: { id: userId },
        data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
      });
  }

  /* ── 소셜 로그인 (공통 계정: 우주스테이 · 우주밸리) ── */

  socialProviders() {
    return this.social.enabled();
  }

  /** 돌아올 주소는 우리 화면(WEB_ORIGIN)의 /app/oauth/ 아래만 — 남의 사이트로 코드가 새지 않게 */
  checkRedirect(uri: string) {
    const origins = this.config
      .get('WEB_ORIGIN', { infer: true })
      .split(',')
      .map((o) => o.trim().replace(/\/$/, ''));
    if (!origins.some((o) => uri.startsWith(`${o}/app/oauth/`))) throw Errors.badRedirect();
  }

  socialAuthorizeUrl(p: SocialProviderId, redirectUri: string, state: string) {
    this.checkRedirect(redirectUri);
    const url = this.social.authorizeUrl(p, redirectUri, state);
    if (!url) throw Errors.socialFailed();
    return { url };
  }

  /**
   * 소셜 로그인. 붙어 있는 계정이 있으면 바로 로그인,
   * 처음이면 linkToken 을 주고 휴대폰 인증(purpose 'link')을 받는다 → POST /auth/social/link.
   * 이메일이 같아도 자동으로 합치지 않는다 (다른 사람 계정 가로채기 방지) — 계정은 휴대폰 번호로만 정한다.
   */
  async socialLogin(p: SocialProviderId, dto: SocialCodeDto) {
    this.checkRedirect(dto.redirectUri);
    const profile = await this.social.exchange(p, dto.code, dto.redirectUri, dto.state);
    if (!profile?.providerId) throw Errors.socialFailed();
    const linked = await this.prisma.userSocial.findUnique({
      where: { provider_providerId: { provider: PROVIDER[p], providerId: profile.providerId } },
      include: { user: true },
    });
    if (linked) {
      await this.linkEmployeeRecords(linked.user);
      await this.tokens.touchLogin(linked.user.id, true);
      return { linked: true as const, user: this.publicUser(linked.user), ...(await this.tokens.issue(linked.user)) };
    }
    const linkToken = await this.tokens.signSocialLink({
      provider: PROVIDER[p],
      providerId: profile.providerId,
      email: profile.email?.toLowerCase() ?? null,
      nickname: profile.nickname?.slice(0, 30) ?? null,
    });
    return { linked: false as const, linkToken, nickname: profile.nickname ?? null };
  }

  /** 휴대폰 인증까지 마친 소셜 로그인 → 그 번호 계정에 붙인다. 번호 계정이 없으면 새로 만든다 (비밀번호 없이) */
  async socialLink(dto: SocialLinkDto) {
    const claims = await this.tokens.readSocialLink(dto.linkToken);
    const phone = await this.tokens.readVerification(dto.verificationToken, 'link');
    const taken = await this.prisma.userSocial.findUnique({
      where: { provider_providerId: { provider: claims.provider, providerId: claims.providerId } },
    });
    let user = await this.prisma.user.findUnique({ where: { phone } });
    if (taken && taken.userId !== user?.id) throw Errors.socialTaken();
    if (!user) {
      if (!dto.agreements?.terms || !dto.agreements?.privacy) throw Errors.termsRequired();
      const now = new Date();
      user = await this.prisma.user.create({
        data: {
          phone,
          name: (dto.name?.trim() || claims.nickname || '회원').slice(0, 30),
          email: claims.email,
          passwordHash: null,
          termsAgreedAt: now,
          privacyAgreedAt: now,
          marketingAgreedAt: dto.agreements.marketing ? now : null,
        },
      });
    }
    if (!taken)
      await this.prisma.userSocial.create({
        data: { userId: user.id, provider: claims.provider, providerId: claims.providerId, email: claims.email },
      });
    await this.linkEmployeeRecords(user);
    await this.tokens.touchLogin(user.id, true);
    return { user: this.publicUser(user), ...(await this.tokens.issue(user)) };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const phone = await this.tokens.readVerification(dto.verificationToken, 'reset');
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user) throw Errors.verificationRequired();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await bcrypt.hash(dto.password, 10), failedLogins: 0, lockedUntil: null },
      }),
      // 비밀번호를 바꾸면 다른 기기 로그인은 모두 끊는다
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { ok: true };
  }

  /**
   * 내 정보 + 업장. 화면 서버가 요청마다 부르므로 '앱 열기' 사용 기록은 여기서 하루 한 번 남긴다 (PO-04).
   * properties[].pilot — 실증 업장이면 묶음·시작일·끝나는 날 (PO-11), features.rates — 요금·재고 메뉴를 보일지.
   * trialDays — 새 업장 무료 체험 일수 (온보딩·구독 문구용, PO-09).
   */
  /** 혜택·이벤트 알림(광고성 정보) 받기 — 켜고 끈 시각을 남긴다 */
  async setMarketing(userId: string, agree: boolean) {
    await this.prisma.user.update({ where: { id: userId }, data: { marketingAgreedAt: agree ? new Date() : null } });
    return { marketing: agree };
  }

  /**
   * 회원 탈퇴 — 계정과 함께 휴대폰 번호·이름·이메일·소셜 연결·로그인 기록·알림·기기 정보를 바로 지운다.
   * 업장 기록(매출·결제·직원 명부 등)은 업장 것이라 남는다 (게시한 답글·메모의 작성자 칸만 비움).
   * 혼자 사장님인 업장이 있으면 먼저 정리해야 한다 (업장이 주인 없이 남지 않게).
   */
  async withdraw(userId: string, dto: { confirm: string; password?: string }) {
    if (dto.confirm.trim() !== '탈퇴') throw Errors.badInput("'탈퇴'를 정확히 입력해 주세요.");
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash) {
      const ok = dto.password ? await bcrypt.compare(dto.password, user.passwordHash) : false;
      if (!ok) throw Errors.badCredentials();
    }
    const owned = await this.prisma.membership.findMany({
      where: { userId, role: 'OWNER' },
      select: { propertyId: true, property: { select: { name: true } } },
    });
    const sole: string[] = [];
    for (const m of owned) {
      const owners = await this.prisma.membership.count({ where: { propertyId: m.propertyId, role: 'OWNER' } });
      if (owners <= 1) sole.push(m.property.name);
    }
    if (sole.length) throw Errors.soleOwner(sole);
    await this.prisma.user.delete({ where: { id: userId } });
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { memberships: { include: { property: true }, orderBy: { createdAt: 'asc' } } },
    });
    await this.events.recordDaily('APP_OPEN', { userId });
    const today = kstDate();
    // 이 계정과 연결된 재직 중 직원 기록 (출퇴근 버튼용 — 사장님·매니저도 직원 명단에 있으면 찍을 수 있다)
    const employees = await this.prisma.employee.findMany({
      where: { userId, OR: [{ resignedAt: null }, { resignedAt: { gte: dateOnly(today) } }] },
      select: { id: true, propertyId: true },
    });
    return {
      ...this.publicUser(user),
      /** 혜택·이벤트 알림 받기 동의 (광고성 정보 — 설정에서 끌 수 있다) */
      marketing: Boolean(user.marketingAgreedAt),
      /** 비밀번호가 있는 계정인가 (소셜로만 가입하면 없음 — 탈퇴 때 비밀번호를 묻지 않는다) */
      hasPassword: Boolean(user.passwordHash),
      trialDays: this.config.get('TRIAL_DAYS', { infer: true }) ?? 30,
      properties: user.memberships.map((m) => {
        const pilot = pilotInfo(m.property, today);
        return {
          id: m.property.id,
          name: m.property.name,
          type: m.property.type,
          rooms: m.property.rooms,
          role: m.role,
          pilot,
          // 실증(1차 파일럿)에는 요금·재고가 없다 — 실증 기간 동안 메뉴를 숨긴다
          features: { rates: !pilot?.active },
          /** 이 업장 직원 명단에서 나와 연결된 기록 — 있으면 출퇴근(/staff/me · attendance/clock)을 쓸 수 있다 */
          employeeId: employees.find((e) => e.propertyId === m.property.id)?.id ?? null,
          /** 출근 확인 설정 — locationSet false 면 앱이 사장님께 "업장 위치를 정해 주세요" 안내 */
          clock: clockSettings(m.property),
        };
      }),
    };
  }

  private publicUser(u: { id: string; phone: string; name: string; email: string | null }) {
    return { id: u.id, phone: u.phone, name: u.name, email: u.email };
  }
}
