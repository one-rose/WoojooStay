import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsCalendarDate, IsMonth } from '../common/validation/date-fields.js';
import { ExpenseCategory, PayMethod, VendorTerms } from '../generated/prisma/enums.js';

export class MonthQuery {
  @ApiPropertyOptional({ example: '2026-12' })
  @IsOptional()
  @IsMonth()
  month?: string;
}

export class VendorDto {
  @ApiProperty({ example: '크린린넨' })
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name: string;

  @ApiProperty({ enum: ExpenseCategory })
  @IsEnum(ExpenseCategory)
  category: ExpenseCategory;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) contactName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @ApiPropertyOptional({ example: '국민' }) @IsOptional() @IsString() @MaxLength(20) bankName?: string;

  @ApiPropertyOptional({ description: '계좌번호 — 숫자·하이픈. 비우면 그대로 두고, "-" 한 글자면 지운다' })
  @IsOptional()
  @IsString()
  @Matches(/^(-|[0-9-]{6,30})$/, { message: '계좌번호는 숫자와 - 만 넣어 주세요.' })
  accountNo?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) accountHolder?: string;

  @ApiProperty({ enum: VendorTerms })
  @IsEnum(VendorTerms)
  terms: VendorTerms;

  @ApiPropertyOptional({ description: 'MONTHLY 일 때 지급일 1~31' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  payDay?: number;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) memo?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class InvoiceDto {
  @ApiProperty({ example: '2026-12-28' }) @IsCalendarDate() date: string;
  @ApiProperty({ example: 1310000 }) @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000_000) amount: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) memo?: string;
  @ApiPropertyOptional({ description: 'false = 명세서 확인 필요 (지출에는 아직 안 잡음)' })
  @IsOptional()
  @IsBoolean()
  checked?: boolean;
}

export class PaymentDto {
  @ApiProperty({ example: '2026-12-31' }) @IsCalendarDate() date: string;
  @ApiProperty({ example: 1310000 }) @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000_000) amount: number;
  @ApiPropertyOptional({ enum: PayMethod }) @IsOptional() @IsEnum(PayMethod) method?: PayMethod;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) memo?: string;
}

export class BatchPayItem {
  @ApiProperty() @IsUUID() vendorId: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000_000) amount: number;
}

export class BatchPayDto {
  @ApiProperty({ example: '2027-01-02' }) @IsCalendarDate() date: string;
  @ApiProperty({ type: [BatchPayItem] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => BatchPayItem)
  items: BatchPayItem[];
}

export class TransferFileQuery {
  @ApiProperty({ description: '쉼표로 거래처 id' })
  @IsString()
  @MaxLength(4000)
  vendorIds: string;
}

export class FixedCostDto {
  @ApiProperty({ example: '월세' }) @IsString() @MinLength(1) @MaxLength(40) name: string;
  @ApiProperty({ enum: ExpenseCategory }) @IsEnum(ExpenseCategory) category: ExpenseCategory;
  @ApiProperty({ example: 2200000 }) @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000_000) amount: number;
  @ApiProperty({ example: 25 }) @Type(() => Number) @IsInt() @Min(1) @Max(31) payDay: number;
  @ApiPropertyOptional({ enum: PayMethod }) @IsOptional() @IsEnum(PayMethod) method?: PayMethod;
  @ApiPropertyOptional() @IsOptional() @IsUUID() vendorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
