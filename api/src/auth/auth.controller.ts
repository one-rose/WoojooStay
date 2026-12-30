import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, type AuthUser } from '../common/decorators/auth.decorators.js';
import { AuthService } from './auth.service.js';
import {
  LoginDto,
  RefreshDto,
  ResetPasswordDto,
  SendCodeDto,
  SignupDto,
  SocialCodeDto,
  SocialLinkDto,
  VerifyCodeDto,
  WithdrawDto,
  MarketingDto,
} from './dto/auth.dto.js';
import { Errors } from '../common/errors/app-error.js';
import { SOCIAL_PROVIDERS, type SocialProviderId } from './social.js';
import { TokensService } from './tokens.service.js';

@ApiTags('인증 (F0-01)')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('phone/send-code')
  @HttpCode(200)
  @ApiOperation({ summary: '휴대폰 인증번호 발송 (3분 유효)' })
  sendCode(@Body() dto: SendCodeDto) {
    return this.auth.sendCode(dto.phone, dto.purpose);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('phone/verify')
  @HttpCode(200)
  @ApiOperation({ summary: '인증번호 확인 → verificationToken' })
  verify(@Body() dto: VerifyCodeDto) {
    return this.auth.verifyCode(dto.phone, dto.purpose, dto.code);
  }

  @Public()
  @Post('signup')
  @ApiOperation({ summary: '가입 (약관 동의 포함)' })
  signup(@Body() dto: SignupDto) {
    return this.auth.signup(dto);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: '휴대폰 번호 + 비밀번호 로그인' })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Get('social/providers')
  @ApiOperation({ summary: '켜져 있는 소셜 로그인 (키가 있는 것만)' })
  socialProviders() {
    return this.auth.socialProviders();
  }

  @Public()
  @Get('social/:provider/authorize-url')
  @ApiOperation({ summary: '소셜 로그인 화면 주소' })
  socialAuthorizeUrl(
    @Param('provider') p: string,
    @Query('redirectUri') redirectUri: string,
    @Query('state') state: string,
  ) {
    if (!state || state.length < 8) throw Errors.socialFailed();
    return this.auth.socialAuthorizeUrl(this.provider(p), String(redirectUri ?? ''), state);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('social/link')
  @HttpCode(200)
  @ApiOperation({ summary: '처음 쓰는 소셜 로그인 → 휴대폰 인증한 번호 계정에 붙이기 (없으면 새 계정)' })
  socialLink(@Body() dto: SocialLinkDto) {
    return this.auth.socialLink(dto);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('social/:provider')
  @HttpCode(200)
  @ApiOperation({ summary: '소셜 로그인 — 붙은 계정이 있으면 토큰, 처음이면 linkToken (휴대폰 인증 필요)' })
  socialLogin(@Param('provider') p: string, @Body() dto: SocialCodeDto) {
    return this.auth.socialLogin(this.provider(p), dto);
  }

  private provider(p: string): SocialProviderId {
    if (!(SOCIAL_PROVIDERS as string[]).includes(p)) throw Errors.socialFailed();
    return p as SocialProviderId;
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: '토큰 갱신 (리프레시 토큰은 1회용)' })
  refresh(@Body() dto: RefreshDto) {
    return this.tokens.rotate(dto.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body() dto: RefreshDto) {
    await this.tokens.revoke(dto.refreshToken);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(200)
  @ApiOperation({ summary: '비밀번호 재설정 (휴대폰 인증 후)' })
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  @ApiBearerAuth()
  @Patch('me/marketing')
  @ApiOperation({ summary: '혜택·이벤트 알림 받기 켜기·끄기' })
  marketing(@CurrentUser() user: AuthUser, @Body() dto: MarketingDto) {
    return this.auth.setMarketing(user.id, dto.agree);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('withdraw')
  @HttpCode(204)
  @ApiOperation({ summary: '회원 탈퇴 — 계정·개인정보를 바로 지움 (혼자 사장님인 업장이 있으면 거절)' })
  async withdraw(@CurrentUser() user: AuthUser, @Body() dto: WithdrawDto) {
    await this.auth.withdraw(user.id, dto);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: '내 정보 + 내가 속한 업장' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
