import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApprovalStatus } from '@prisma/client';

export class ListPractitionersQueryDto {
  @ApiPropertyOptional({
    enum: ApprovalStatus,
    example: ApprovalStatus.pending,
    description: 'Filter by verification status (pending, approved, rejected)',
  })
  @IsOptional()
  @IsEnum(ApprovalStatus)
  status?: ApprovalStatus;

  @ApiPropertyOptional({
    enum: ApprovalStatus,
    example: ApprovalStatus.pending,
    description: 'Alias for status filter by verification status',
  })
  @IsOptional()
  @IsEnum(ApprovalStatus)
  verificationStatus?: ApprovalStatus;

  @ApiPropertyOptional({
    example: 'PMDC-12345',
    description: 'Search by name, email, phone, or license registration number',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ default: 1, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, example: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100, { message: 'limit cannot exceed 100 (PAGINATION_LIMIT_EXCEEDED)' })
  limit?: number = 20;
}

export class RevokePractitionerDto {
  @ApiProperty({
    example: 'Medical license suspended by PMDC',
    description: 'Mandatory reason explaining why an approved practitioner verification is being revoked',
    minLength: 3,
    maxLength: 500,
  })
  @IsNotEmpty({ message: 'Revocation reason is required' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(3, { message: 'Revocation reason must be at least 3 characters' })
  @MaxLength(500, { message: 'Revocation reason cannot exceed 500 characters' })
  reason: string;
}

export class ApprovePractitionerDto {
  @ApiPropertyOptional({
    example: 'PMDC registration verified against registry',
    description: 'Optional approval notes',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Explicit verification-admin acceptance required when practitioner includes an Other qualification',
  })
  @IsOptional()
  @IsBoolean()
  acceptOtherQualification?: boolean;
}

export class RejectPractitionerDto {
  @ApiProperty({
    example: 'Submitted PMDC registration certificate is expired or illegible',
    description: 'Required reason explaining why the practitioner application was rejected',
    minLength: 3,
    maxLength: 500,
  })
  @IsNotEmpty({ message: 'Rejection reason is required' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(3, { message: 'Rejection reason must be at least 3 characters' })
  @MaxLength(500, { message: 'Rejection reason cannot exceed 500 characters' })
  reason: string;
}

export class PractitionerDecisionResponseDto {
  @ApiProperty({ example: 'd0000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001' })
  userId: string;

  @ApiProperty({ enum: ApprovalStatus, example: ApprovalStatus.approved })
  verificationStatus: ApprovalStatus;

  @ApiProperty({ enum: ApprovalStatus, example: ApprovalStatus.pending })
  previousStatus: ApprovalStatus;

  @ApiPropertyOptional({ example: 'a0000000-0000-4000-8000-000000000001' })
  verifiedByUserId?: string | null;

  @ApiPropertyOptional({ example: '2026-12-03T12:00:00.000Z' })
  verifiedAt?: Date | null;

  @ApiProperty({ example: 0 })
  revokedTokensCount: number;

  @ApiProperty({ example: 'Practitioner verification status updated to approved' })
  message: string;
}

export class PractitionerCredentialSummaryDto {
  @ApiProperty({ example: 'e0000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'pmdc_license' })
  docType: string;

  @ApiProperty({ example: 'pmdc-certificate.pdf' })
  fileName: string;

  @ApiProperty({ example: 'application/pdf' })
  contentType: string;

  @ApiProperty({ example: 204800 })
  sizeBytes: number;

  @ApiProperty({ enum: ApprovalStatus, example: ApprovalStatus.pending })
  status: ApprovalStatus;

  @ApiProperty({
    example: '/v1/admin/practitioners/d0000000-0000-4000-8000-000000000001/credentials/e0000000-0000-4000-8000-000000000001',
    description: 'Authenticated backend download path (never a public URL)',
  })
  downloadUrl: string;

  @ApiProperty({ example: '2026-12-01T10:00:00.000Z' })
  createdAt: Date;
}
