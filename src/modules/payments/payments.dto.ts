import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod, PaymentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { TEST_OUTCOMES, TestOutcome } from './payment-provider';

export class CheckoutDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  appointmentId: string;

  @ApiProperty({ minLength: 1, maxLength: 128 })
  @IsString()
  @Length(1, 128)
  @Matches(/^[A-Za-z0-9_-]+$/)
  idempotencyKey: string;
}

export class TestPaymentResultDto {
  @ApiProperty({ enum: TEST_OUTCOMES })
  @IsIn(TEST_OUTCOMES)
  outcome: TestOutcome;
}

export class PaymentStatusDto {
  @ApiProperty({ enum: PaymentStatus, nullable: true })
  status: PaymentStatus | null;
}

export class PaymentSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  appointmentId: string;

  @ApiProperty({ description: 'Amount in PKR paisa' })
  amountMinor: number;

  @ApiProperty({ enum: ['PKR'] })
  currency: 'PKR';

  @ApiProperty({ enum: PaymentMethod })
  method: PaymentMethod;

  @ApiProperty({ enum: PaymentStatus })
  status: PaymentStatus;

  @ApiProperty({ type: String, nullable: true })
  checkoutReference: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  paidAt: Date | null;
}

export class PaymentListQueryDto {
  @ApiPropertyOptional({ default: 1, maximum: 100000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class PaymentWebhookAckDto {
  @ApiProperty({ example: true })
  received: boolean;
}
