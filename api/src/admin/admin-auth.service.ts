import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { Errors } from '../common/errors/app-error.js';
import { Vault } from '../common/utils/crypto.js';
import { newTotpSecret, otpauthUrl, verifyTotp } from '../common/utils/totp.js';
import type { Env } from '../config/env.js';
import type { AdminRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ADMIN_LOGIN_ID } from './dto/admin.dto.js';

/** 운영자 토큰은 8시간. 리프레시 없이 만료되면 다시 로그인 */
export const ADMIN_TTL_SECONDS = 8 * 60 * 60;

// 없는 아이디여도 같은 시간이 걸리도록 비교에 쓰는 해시
const DUMMY_HASH = bcrypt.hashSync('woojoo-not-a-password', 10);

/** 비밀번호·인증 코드를 이만큼 연달아 틀리면 15분 잠근다 */
const ADMIN_LOCK_AFTER = 5;
const LOCK_MINUTES = 15;

export function toAdminView(a: {
  id: string;
  loginId: string;
  name: string;
  role: AdminRole;
  lastLoginAt: Date | null;
  otpEnabledAt?: Date | null;
}) {
  return {
    id: a.id,
    loginId: a.loginId,
    name: a.name,
    role: a.role,
    lastLoginAt: a.lastLoginAt,
    otpEnabled: Boolean(a.otpEnabledAt),
  };
}

@Injectable()
export class AdminAuthService {
  private readonly vault: Vault;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService<Env, true>,
  ) {
    this.vault = new Vault(config.get('CREDENTIALS_KEY', { infer: true }));
  }

  /**
   * 아이디 · 비밀번호 (+ 2단계 인증을 켰으면 인증 앱 6자리).
   * 5번 연달아 틀리면 15분 잠근다. 코드가 빠지면 OTP_REQUIRED 로 알려 화면이 코드 칸을 띄운다.
   */
  async login(loginId: string, password: string, otp?: string) {
    const admin = await this.prisma.adminUser.findUnique({ where: { loginId } });
    const ok = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
    if (admin?.lockedUntil && admin.lockedUntil > new Date()) throw Errors.adminLocked();
    if (!admin || !ok || !admin.isActive) {
      if (admin) await this.countFailure(admin.id);
      throw Errors.adminBadCredentials();
    }
    if (admin.otpEnabledAt && admin.otpSecret) {
      if (!otp) throw Errors.otpRequired();
      if (!verifyTotp(this.vault.decrypt(admin.otpSecret), otp)) {
        await this.countFailure(admin.id);
        throw Errors.otpInvalid();
      }
    }
    const updated = await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date(), failedLogins: 0, lockedUntil: null },
    });
    const accessToken = await this.jwt.signAsync(
      { sub: admin.id, loginId: admin.loginId, role: admin.role, typ: 'admin' },
      { expiresIn: ADMIN_TTL_SECONDS },
    );
    return { accessToken, expiresIn: ADMIN_TTL_SECONDS, admin: toAdminView(updated) };
  }

  private async countFailure(id: string) {
    const a = await this.prisma.adminUser.update({
      where: { id },
      data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    if (a.failedLogins >= ADMIN_LOCK_AFTER)
      await this.prisma.adminUser.update({
        where: { id },
        data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
      });
  }

  async me(id: string) {
    const admin = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!admin || !admin.isActive) throw Errors.tokenInvalid();
    return toAdminView(admin);
  }

  /** 2단계 인증 준비 — 새 비밀값을 만들어 두고 인증 앱에 등록할 주소를 준다. 코드를 맞혀야 켜진다 */
  async otpSetup(id: string) {
    const admin = await this.prisma.adminUser.findUniqueOrThrow({ where: { id } });
    if (admin.otpEnabledAt) throw Errors.conflict();
    const secret = newTotpSecret();
    await this.prisma.adminUser.update({ where: { id }, data: { otpSecret: this.vault.encrypt(secret) } });
    return { secret, url: otpauthUrl(secret, admin.loginId, 'WOOJOO STAY 운영') };
  }

  async otpEnable(id: string, code: string) {
    const admin = await this.prisma.adminUser.findUniqueOrThrow({ where: { id } });
    if (!admin.otpSecret || !verifyTotp(this.vault.decrypt(admin.otpSecret), code)) throw Errors.otpInvalid();
    const a = await this.prisma.adminUser.update({ where: { id }, data: { otpEnabledAt: new Date() } });
    return toAdminView(a);
  }

  /** 내 2단계 인증 끄기 — 비밀번호와 지금 코드를 둘 다 맞혀야 한다 */
  async otpDisable(id: string, password: string, code: string) {
    const admin = await this.prisma.adminUser.findUniqueOrThrow({ where: { id } });
    if (!(await bcrypt.compare(password, admin.passwordHash))) throw Errors.adminBadCredentials();
    if (!admin.otpSecret || !verifyTotp(this.vault.decrypt(admin.otpSecret), code)) throw Errors.otpInvalid();
    const a = await this.prisma.adminUser.update({ where: { id }, data: { otpSecret: null, otpEnabledAt: null } });
    return toAdminView(a);
  }
}

/** CLI·시드와 API 가 같은 규칙으로 운영자를 만든다 */
export async function createAdminUser(
  prisma: PrismaService | { adminUser: PrismaService['adminUser'] },
  input: { loginId: string; name: string; password: string; role?: AdminRole },
) {
  const loginId = input.loginId.trim().toLowerCase();
  if (!ADMIN_LOGIN_ID.test(loginId)) throw Errors.adminIdInvalid();
  const exists = await prisma.adminUser.findUnique({ where: { loginId } });
  if (exists) throw Errors.adminIdTaken();
  const admin = await prisma.adminUser.create({
    data: {
      loginId,
      name: input.name,
      passwordHash: await bcrypt.hash(input.password, 10),
      role: input.role ?? 'OPERATOR',
    },
  });
  return toAdminView(admin);
}
