import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import {
  ConsentStatus,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  ConsentAccessType,
} from '@prisma/client';

export class QueryConsentsDto {
  @ApiPropertyOptional({
    enum: ConsentStatus,
    description: 'Filter consents by lifecycle status (active, withdrawn, expired)',
    example: ConsentStatus.active,
  })
  @IsOptional()
  @IsEnum(ConsentStatus)
  status?: ConsentStatus;

  @ApiPropertyOptional({
    enum: ConsentGranteeType,
    description: 'Filter consents by grantee type (organization or practitioner)',
    example: ConsentGranteeType.practitioner,
  })
  @IsOptional()
  @IsEnum(ConsentGranteeType)
  granteeType?: ConsentGranteeType;

  @ApiPropertyOptional({
    description: 'Filter consents by specific grantee entity UUID',
    example: 'd3b07384-d113-494b-9c8e-aa8939a06f33',
  })
  @IsOptional()
  @IsUUID('4')
  granteeId?: string;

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
    enum: ConsentAccessType,
    description: 'Filter consents by access type (read or write)',
    example: ConsentAccessType.read,
  })
  @IsOptional()
  @IsEnum(ConsentAccessType)
  accessType?: ConsentAccessType;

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
