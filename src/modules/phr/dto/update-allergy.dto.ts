import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString, MaxLength } from 'class-validator';
import { AllergyClinicalStatus, AllergySeverity } from '@prisma/client';

export class UpdateAllergyDto {
  @ApiPropertyOptional({
    enum: AllergyClinicalStatus,
    example: AllergyClinicalStatus.resolved,
    description: 'Updated allergy clinical status',
  })
  @IsOptional()
  @IsEnum(AllergyClinicalStatus)
  clinicalStatus?: AllergyClinicalStatus;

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
