import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsUUID,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  ConsentStatus,
  ConsentDataType,
  ConsentPurpose,
} from '@prisma/client';

export class QueryReceivedConsentsDto {
  @ApiPropertyOptional({
    description: 'Filter for a specific organization UUID when caller belongs to multiple facilities',
    example: 'd3b07384-d113-494b-9c8e-aa8939a06f33',
  })
  @IsOptional()
  @IsUUID('4')
  organizationId?: string;

  @ApiPropertyOptional({
    enum: ConsentStatus,
    description: 'Filter consents by lifecycle status (defaults to active if omitted)',
    example: ConsentStatus.active,
  })
  @IsOptional()
  @IsEnum(ConsentStatus)
  status?: ConsentStatus;

  @ApiPropertyOptional({
    enum: ConsentDataType,
    description: 'Filter consents by clinical data type',
    example: ConsentDataType.all,
  })
  @IsOptional()
  @IsEnum(ConsentDataType)
  dataType?: ConsentDataType;

  @ApiPropertyOptional({
    enum: ConsentPurpose,
    description: 'Filter consents by authorized medical purpose',
    example: ConsentPurpose.treatment,
  })
  @IsOptional()
  @IsEnum(ConsentPurpose)
  purpose?: ConsentPurpose;

  @ApiPropertyOptional({
    description: 'Pagination page number (1-based)',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Maximum items per page',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

