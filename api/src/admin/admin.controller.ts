import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminOnly, CurrentAdmin, Public, type AuthAdmin } from '../common/decorators/auth.decorators.js';
import { AdminRole } from '../generated/prisma/enums.js';
import { AdminAuditInterceptor } from './admin-audit.interceptor.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminOfficeService } from './admin-office.service.js';
import { AdminService } from './admin.service.js';
import { PilotKpiQuery, PilotSurveyDto, SetPilotDto, SupportNoteDto } from './dto/pilot.dto.js';
import { PilotService } from './pilot.service.js';
import {
  AdminLoginDto,
  AnnouncementDto,
  AssignManagerDto,
  AuditQuery,
  CreateAdminDto,
  CreateInquiryDto,
  ListInquiriesQuery,
  ListPropertiesQuery,
  ListUsersQuery,
  UpdateInquiryDto,
  OtpCodeDto,
  SmsLogQueryDto,
  OtpDisableDto,
} from './dto/admin.dto.js';

@ApiTags('운영자 인증')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: '운영자 이메일 + 비밀번호 로그인 (토큰 8시간)' })
  login(@Body() dto: AdminLoginDto) {
    return this.auth.login(dto.loginId, dto.password, dto.otp);
  }

  @AdminOnly([])
  @ApiBearerAuth()
  @Get('me')
  me(@CurrentAdmin() admin: AuthAdmin) {
    return this.auth.me(admin.id);
  }

  @AdminOnly([])
  @ApiBearerAuth()
  @Post('otp/setup')
  @HttpCode(200)
  @ApiOperation({ summary: '2단계 인증 준비 — 인증 앱에 등록할 주소' })
  otpSetup(@CurrentAdmin() admin: AuthAdmin) {
    return this.auth.otpSetup(admin.id);
  }

  @AdminOnly([])
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('otp/enable')
  @HttpCode(200)
  otpEnable(@CurrentAdmin() admin: AuthAdmin, @Body() dto: OtpCodeDto) {
    return this.auth.otpEnable(admin.id, dto.code);
  }

  @AdminOnly([])
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('otp/disable')
  @HttpCode(200)
  otpDisable(@CurrentAdmin() admin: AuthAdmin, @Body() dto: OtpDisableDto) {
    return this.auth.otpDisable(admin.id, dto.password, dto.code);
  }
}

@ApiTags('운영자 (F0-14)')
@ApiBearerAuth()
@AdminOnly([])
@UseInterceptors(AdminAuditInterceptor)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly pilot: PilotService,
    private readonly office: AdminOfficeService,
  ) {}

  @Get('dashboard')
  @ApiOperation({ summary: '대시보드 — 핵심 숫자, 12주 추이, 활성화 단계, 오늘 할 일' })
  dashboard() {
    return this.office.dashboard();
  }

  @Get('users')
  @ApiOperation({ summary: '회원 목록 (이름 · 휴대폰 · 이메일 검색)' })
  users(@Query() query: ListUsersQuery) {
    return this.office.users(query.q, query.filter);
  }

  @Get('billing')
  @ApiOperation({ summary: '구독 · 결제 — 요금제별 수, 이번 달 결제, 체험 끝나는 곳' })
  billing() {
    return this.office.billing();
  }

  @Get('announcements')
  announcements() {
    return this.office.announcements();
  }

  @Post('announcements')
  @ApiOperation({ summary: '공지 보내기 — 전체 또는 고른 업장의 사장님 · 매니저에게 알림' })
  sendAnnouncement(@CurrentAdmin() admin: AuthAdmin, @Body() dto: AnnouncementDto) {
    return this.office.sendAnnouncement(admin.id, dto);
  }

  @Get('audit')
  @ApiOperation({ summary: '운영자 활동 기록 (최근 100건씩)' })
  audit(@Query() query: AuditQuery) {
    return this.office.audit(query.adminId, query.before);
  }

  @Get('properties/:id/usage')
  usage(@Param('id', ParseUUIDPipe) id: string) {
    return this.office.propertyUsage(id);
  }

  @Get('overview')
  @ApiOperation({ summary: '요약 — 업장 수, 체험·유료, 월 구독 매출, 수집 오류, 새 문의' })
  overview() {
    return this.admin.overview();
  }

  @Get('properties')
  @ApiOperation({ summary: '업장 목록 (검색, 오류·체험 필터)' })
  properties(@Query() query: ListPropertiesQuery) {
    return this.admin.listProperties(query);
  }

  @Get('properties/:id')
  property(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.propertyDetail(id);
  }

  @Patch('properties/:id/manager')
  @ApiOperation({ summary: '담당 운영자 지정' })
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignManagerDto) {
    return this.admin.assignManager(id, dto.managerId);
  }

  @Patch('properties/:id/pilot')
  @ApiOperation({ summary: '실증 업장 지정·해제 (group null 이면 해제, 시작일 기본 오늘)' })
  async setPilot(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetPilotDto) {
    await this.pilot.setPilot(id, dto.group, dto.startedAt);
    return this.admin.propertyDetail(id);
  }

  @Put('properties/:id/pilot-survey')
  @ApiOperation({ summary: '실증 설문 값 — 기준선 · 만족도(4주·8주) · 지불의사 (보낸 칸만, null 이면 비움)' })
  survey(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdmin, @Body() dto: PilotSurveyDto) {
    return this.pilot.saveSurvey(id, admin.id, dto);
  }

  @Get('properties/:id/notes')
  @ApiOperation({ summary: '지원 메모 (통화·방문 기록) 최근 100건' })
  notes(@Param('id', ParseUUIDPipe) id: string) {
    return this.pilot.notes(id);
  }

  @Post('properties/:id/notes')
  @ApiOperation({ summary: '지원 메모 추가' })
  addNote(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdmin, @Body() dto: SupportNoteDto) {
    return this.pilot.addNote(id, admin.id, dto);
  }

  @Delete('properties/:id/notes/:noteId')
  @HttpCode(204)
  @ApiOperation({ summary: '지원 메모 삭제 (쓴 사람 또는 최고 관리자)' })
  async removeNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @CurrentAdmin() admin: AuthAdmin,
  ) {
    await this.pilot.removeNote(id, noteId, admin);
  }

  @Get('pilot')
  @ApiOperation({ summary: '실증 KPI — 실증 업장 × 기준선·1~8주 (정의 문구 포함)' })
  pilotKpi(@Query() q: PilotKpiQuery) {
    return this.pilot.kpi(q.group);
  }

  @Get('attention')
  @ApiOperation({ summary: '연락할 곳 — 채널 미연결 72시간 · 48시간 넘은 미답변 · 3일 미접속' })
  attention() {
    return this.pilot.attention();
  }

  @Get('sync-issues')
  @ApiOperation({ summary: '수집 오류 채널 목록' })
  syncIssues() {
    return this.admin.syncIssues();
  }

  @Post('sync-issues/:id/retry')
  @HttpCode(200)
  @ApiOperation({ summary: '다시 수집' })
  retry(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.retrySync(id);
  }

  @Post('sync-issues/:id/notify')
  @HttpCode(200)
  @ApiOperation({ summary: '사장님께 계정 재확인 알림' })
  notify(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.notifySyncIssue(id);
  }

  @Get('inquiries')
  inquiries(@Query() query: ListInquiriesQuery) {
    return this.admin.listInquiries(query.status);
  }

  @Patch('inquiries/:id')
  @ApiOperation({ summary: '문의 상태·메모' })
  updateInquiry(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AuthAdmin,
    @Body() dto: UpdateInquiryDto,
  ) {
    return this.admin.updateInquiry(id, admin.id, dto);
  }

  @Get('sms')
  @ApiOperation({ summary: '문자·알림톡 발송 기록 (번호는 끝 4자리)' })
  sms(@Query() q: SmsLogQueryDto) {
    return this.office.smsLog(q);
  }

  @Get('errors')
  @ApiOperation({ summary: '서버 오류 묶음' })
  errors(@Query('all') all?: string) {
    return this.office.errorIssues(all === 'true');
  }

  @Post('errors/:id/resolve')
  @HttpCode(200)
  resolveError(@Param('id', ParseUUIDPipe) id: string) {
    return this.office.resolveError(id);
  }

  @Get('admins')
  admins() {
    return this.admin.listAdmins();
  }

  @Post('admins')
  @AdminOnly([AdminRole.SUPER])
  @ApiOperation({ summary: '운영자 추가 (최고 관리자만)' })
  createAdmin(@Body() dto: CreateAdminDto) {
    return this.admin.createAdmin(dto);
  }

  @Post('admins/:id/deactivate')
  @HttpCode(200)
  @AdminOnly([AdminRole.SUPER])
  deactivate(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdmin) {
    return this.admin.setAdminActive(id, admin.id, false);
  }

  @Post('admins/:id/reset-otp')
  @HttpCode(200)
  @AdminOnly([AdminRole.SUPER])
  @ApiOperation({ summary: '운영자 2단계 인증·로그인 잠금 풀기 (휴대폰 분실)' })
  resetOtp(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdmin) {
    return this.admin.resetAdminOtp(id, admin.id);
  }

  @Post('admins/:id/activate')
  @HttpCode(200)
  @AdminOnly([AdminRole.SUPER])
  activate(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdmin) {
    return this.admin.setAdminActive(id, admin.id, true);
  }
}

@ApiTags('도입 문의 (랜딩)')
@Controller('inquiries')
export class InquiriesController {
  constructor(private readonly admin: AdminService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  @ApiOperation({ summary: '도입·파트너 문의 접수 (로그인 없음)' })
  create(@Body() dto: CreateInquiryDto) {
    return this.admin.createInquiry(dto);
  }
}
