import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PropertyRoles } from '../common/decorators/auth.decorators.js';
import { Role } from '../generated/prisma/enums.js';
import { BuildingService } from './building.service.js';

@ApiTags('업장 · 직원 권한 (F0-02, F0-03)')
@ApiBearerAuth()
@Controller('properties/:propertyId/building')
export class BuildingController {
  constructor(private readonly building: BuildingService) {}

  @Get()
  @ApiOperation({
    summary: '건물 현황 — 업장 주소로 받은 건축물대장 요약 + 등록된 객실 (주소가 바뀌었으면 다시 받는다)',
  })
  get(@Param('propertyId', ParseUUIDPipe) propertyId: string) {
    return this.building.get(propertyId);
  }

  @Post('refresh')
  @HttpCode(200)
  @PropertyRoles([Role.OWNER, Role.MANAGER])
  @ApiOperation({ summary: '건물 현황 다시 불러오기' })
  refresh(@Param('propertyId', ParseUUIDPipe) propertyId: string) {
    return this.building.refresh(propertyId);
  }
}
