import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApprovalStatus } from '@prisma/client';

export class ListPractitionersQueryDto {
  @ApiPropertyOptional({ enum: ApprovalStatus, description: 'Filter by credential approval status' })
  @IsOptional()
  @IsEnum(ApprovalStatus)
  verificationStatus?: ApprovalStatus;

  @ApiPropertyOptional({ description: 'Search by name, email, phone, or license registration number' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;
}

export class UpdatePractitionerVerificationDto {
  @ApiProperty({
    enum: ApprovalStatus,
    description: 'Target verification status (approved, rejected, or pending)',
  })
  @IsEnum(ApprovalStatus)
  status: ApprovalStatus;

  @ApiPropertyOptional({
    description: 'Administrative review notes or rejection reason',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
