import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, PropertyRoles, type AuthUser } from '../common/decorators/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import {
  BatchPayDto,
  FixedCostDto,
  InvoiceDto,
  MonthQuery,
  PaymentDto,
  TransferFileQuery,
  VendorDto,
} from './vendors.dto.js';
import { VendorsService } from './vendors.service.js';

const PID = 'propertyId';
const LEAD = [Role.OWNER, Role.MANAGER];

@ApiTags('지출관리 — 거래처 · 지급 · 고정비')
@ApiBearerAuth()
@Controller('properties/:propertyId')
export class VendorsController {
  constructor(private readonly vendors: VendorsService) {}

  @Get('vendors')
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '거래처 목록 + 그 달 매입 · 지급 · 미지급금' })
  list(@Param(PID, ParseUUIDPipe) propertyId: string, @Query() q: MonthQuery) {
    return this.vendors.list(propertyId, q.month);
  }

  @Post('vendors')
  @PropertyRoles(LEAD)
  create(@Param(PID, ParseUUIDPipe) propertyId: string, @Body() dto: VendorDto) {
    return this.vendors.create(propertyId, dto);
  }

  @Get('vendors/:id')
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '거래처 — 그 달 거래명세서 · 지급 내역' })
  detail(
    @Param(PID, ParseUUIDPipe) propertyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: MonthQuery,
  ) {
    return this.vendors.detail(propertyId, id, q.month);
  }

  @Put('vendors/:id')
  @PropertyRoles(LEAD)
  update(
    @Param(PID, ParseUUIDPipe) propertyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VendorDto,
  ) {
    return this.vendors.update(propertyId, id, dto);
  }

  @Delete('vendors/:id')
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '거래처 삭제 — 거래 기록이 있으면 거래 안 함으로' })
  remove(@Param(PID, ParseUUIDPipe) propertyId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.vendors.remove(propertyId, id);
  }

  @Post('vendors/:id/invoices')
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '거래명세서(매입) 등록 — 확인된 건 지출로' })
  addInvoice(
    @Param(PID, ParseUUIDPipe) propertyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: InvoiceDto,
  ) {
    return this.vendors.addInvoice(propertyId, user.id, id, dto);
  }

  @Post('vendor-invoices/:id/check')
  @HttpCode(200)
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '확인 필요 명세서를 확인 → 지출로' })
  checkInvoice(
    @Param(PID, ParseUUIDPipe) propertyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vendors.checkInvoice(propertyId, user.id, id);
  }

  @Delete('vendor-invoices/:id')
  @HttpCode(204)
  @PropertyRoles(LEAD)
  async removeInvoice(@Param(PID, ParseUUIDPipe) propertyId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.vendors.removeInvoice(propertyId, id);
  }

  @Post('vendors/:id/payments')
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '지급 처리' })
  addPayment(
    @Param(PID, ParseUUIDPipe) propertyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: PaymentDto,
  ) {
    return this.vendors.addPayment(propertyId, user.id, id, dto);
  }

  @Post('vendor-payments/batch')
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '여러 거래처 한 번에 지급 처리' })
  batchPay(@Param(PID, ParseUUIDPipe) propertyId: string, @CurrentUser() user: AuthUser, @Body() dto: BatchPayDto) {
    return this.vendors.batchPay(propertyId, user.id, dto);
  }

  @Delete('vendor-payments/:id')
  @HttpCode(204)
  @PropertyRoles(LEAD)
  async removePayment(@Param(PID, ParseUUIDPipe) propertyId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.vendors.removePayment(propertyId, id);
  }

  @Get('vendor-payments/transfer-file')
  @PropertyRoles([Role.OWNER])
  @ApiOperation({ summary: '대량이체 파일(CSV) — 고른 거래처의 미지급금. 계좌번호가 들어 있어 사장님만' })
  async transferFile(
    @Param(PID, ParseUUIDPipe) propertyId: string,
    @Query() q: TransferFileQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ids = q.vendorIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const r = await this.vendors.transferFile(propertyId, ids);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('대량이체.csv')}`);
    res.setHeader('X-Missing-Account', encodeURIComponent(r.missing.join(',')));
    res.setHeader('Cache-Control', 'no-store');
    return r.csv;
  }

  @Get('fixed-costs')
  @PropertyRoles(LEAD)
  @ApiOperation({ summary: '고정비 목록 + 월 합계' })
  fixedList(@Param(PID, ParseUUIDPipe) propertyId: string) {
    return this.vendors.fixedList(propertyId);
  }

  @Post('fixed-costs')
  @PropertyRoles(LEAD)
  createFixed(@Param(PID, ParseUUIDPipe) propertyId: string, @Body() dto: FixedCostDto) {
    return this.vendors.createFixed(propertyId, dto);
  }

  @Put('fixed-costs/:id')
  @PropertyRoles(LEAD)
  updateFixed(
    @Param(PID, ParseUUIDPipe) propertyId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FixedCostDto,
  ) {
    return this.vendors.updateFixed(propertyId, id, dto);
  }

  @Delete('fixed-costs/:id')
  @HttpCode(204)
  @PropertyRoles(LEAD)
  async removeFixed(@Param(PID, ParseUUIDPipe) propertyId: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.vendors.removeFixed(propertyId, id);
  }
}
