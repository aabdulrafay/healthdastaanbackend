import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  MaxLength,
} from 'class-validator';
import {
  AllergyCategory,
  AllergyClinicalStatus,
  AllergyCriticality,
  AllergySeverity,
  AllergyType,
  AllergyVerificationStatus,
} from '@prisma/client';

export class CreateAllergyDto {
  @ApiProperty({ example: '70618', description: 'Substance allergen code (SNOMED-CT / RxNorm)' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  substanceCode: string;

  @ApiProperty({ example: 'Penicillin G', description: 'Substance brand or clinical name' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  substanceDisplay: string;

  @ApiPropertyOptional({
    example: 'Generalized urticaria, mild facial angioedema',
    description: 'Observed adverse reaction manifest',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reaction?: string;

  @ApiPropertyOptional({
    enum: AllergySeverity,
    example: AllergySeverity.moderate,
    description: 'Clinical severity level',
  })
  @IsOptional()
  @IsEnum(AllergySeverity)
  severity?: AllergySeverity;

  @ApiPropertyOptional({
    enum: AllergyClinicalStatus,
    example: AllergyClinicalStatus.active,
    description: 'Clinical status of the allergy',
  })
  @IsOptional()
  @IsEnum(AllergyClinicalStatus)
  clinicalStatus?: AllergyClinicalStatus;

  @ApiPropertyOptional({
    enum: AllergyCategory,
    example: AllergyCategory.medication,
    description: 'Allergy category (food | medication | environment | biologic)',
  })
  @IsOptional()
  @IsEnum(AllergyCategory)
  category?: AllergyCategory;

  @ApiPropertyOptional({
    enum: AllergyType,
    example: AllergyType.allergy,
    description: 'Mechanism type (allergy | intolerance)',
  })
  @IsOptional()
  @IsEnum(AllergyType)
  type?: AllergyType;

  @ApiPropertyOptional({
    enum: AllergyCriticality,
    example: AllergyCriticality.high,
    description: 'Potential clinical harm criticality (low | high | unable_to_assess)',
  })
  @IsOptional()
  @IsEnum(AllergyCriticality)
  criticality?: AllergyCriticality;

  @ApiPropertyOptional({
    enum: AllergyVerificationStatus,
    example: AllergyVerificationStatus.unconfirmed,
    description: 'Verification certainty (unconfirmed | confirmed | refuted | entered_in_error)',
  })
  @IsOptional()
  @IsEnum(AllergyVerificationStatus)
  verificationStatus?: AllergyVerificationStatus;

  @ApiPropertyOptional({
    example: '2026-11-10T10:00:00.000Z',
    description: 'Date/time when the adverse reaction was recorded',
  })
  @IsOptional()
  @IsDateString()
  recordedDate?: string;
}
