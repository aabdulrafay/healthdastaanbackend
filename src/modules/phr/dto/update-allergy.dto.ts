import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString, MaxLength } from 'class-validator';
import {
  AllergyCategory,
  AllergyClinicalStatus,
  AllergyCriticality,
  AllergySeverity,
  AllergyType,
  AllergyVerificationStatus,
} from '@prisma/client';

export class UpdateAllergyDto {
  @ApiPropertyOptional({ example: 'Corrected after confirming the product ingredients' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    enum: AllergyClinicalStatus,
    example: AllergyClinicalStatus.resolved,
    description: 'Updated allergy clinical status',
  })
  @IsOptional()
  @IsEnum(AllergyClinicalStatus)
  clinicalStatus?: AllergyClinicalStatus;

  @ApiPropertyOptional({
    enum: AllergyCategory,
    example: AllergyCategory.medication,
    description: 'Updated allergy category',
  })
  @IsOptional()
  @IsEnum(AllergyCategory)
  category?: AllergyCategory;

  @ApiPropertyOptional({
    enum: AllergyType,
    example: AllergyType.allergy,
    description: 'Updated mechanism type (allergy | intolerance)',
  })
  @IsOptional()
  @IsEnum(AllergyType)
  type?: AllergyType;

  @ApiPropertyOptional({
    enum: AllergyCriticality,
    example: AllergyCriticality.low,
    description: 'Updated clinical criticality',
  })
  @IsOptional()
  @IsEnum(AllergyCriticality)
  criticality?: AllergyCriticality;

  @ApiPropertyOptional({
    enum: AllergyVerificationStatus,
    example: AllergyVerificationStatus.confirmed,
    description: 'Updated verification status',
  })
  @IsOptional()
  @IsEnum(AllergyVerificationStatus)
  verificationStatus?: AllergyVerificationStatus;

  @ApiPropertyOptional({
    enum: AllergySeverity,
    example: AllergySeverity.mild,
    description: 'Updated severity',
  })
  @IsOptional()
  @IsEnum(AllergySeverity)
  severity?: AllergySeverity;

  @ApiPropertyOptional({
    example: 'Reaction resolved following oral antihistamine treatment',
    description: 'Updated reaction notes',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reaction?: string;
}
