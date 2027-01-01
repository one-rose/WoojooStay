import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { IsCalendarDate, IsMonth, IsNotFutureDate } from '../common/validation/date-fields.js';
import { ExpenseCategory } from '../generated/prisma/enums.js';

export class ExpenseQuery {
  @ApiPropertyOptional({ example: '2026-11' })
  @IsOptional()
  @IsMonth()
  month?: string;
}

export class ExpenseDto {
  @ApiProperty({ example: '2026-11-10', description: '오늘까지만' })
  @IsCalendarDate()
  @IsNotFutureDate({ message: '지출 날짜는 오늘까지만 넣을 수 있어요.' })
  date: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  vendor: string;

  @ApiProperty({ enum: ExpenseCategory })
  @IsEnum(ExpenseCategory)
  category: ExpenseCategory;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  amount: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  memo?: string;
}

export class OrderDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  item: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  qty: number;

  @ApiProperty({ example: '박스' })
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  unit: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  vendor: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  amount: number;

  @ApiPropertyOptional({ enum: ExpenseCategory })
  @IsOptional()
  @IsEnum(ExpenseCategory)
  category?: ExpenseCategory;

  @ApiPropertyOptional({ description: '등록된 거래처 — 있으면 입고 때 그 거래처 매입(거래명세서)으로 잡는다' })
  @IsOptional()
  @IsUUID()
  vendorId?: string;
}

export class OrderStatusDto {
  @ApiProperty({ enum: ['ORDERED', 'RECEIVED', 'CANCELLED'] })
  @IsIn(['ORDERED', 'RECEIVED', 'CANCELLED'])
  status: 'ORDERED' | 'RECEIVED' | 'CANCELLED';

  @ApiPropertyOptional({ description: '입고 수량 — 덜 왔으면 발주보다 적게. 비우면 발주 수량 그대로' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  receivedQty?: number;
}
