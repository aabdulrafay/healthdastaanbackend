import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class WithdrawConsentDto {
  @ApiPropertyOptional({
    description: 'Patient-provided rationale for withdrawing this consent early',
    maxLength: 500,
    example: 'Consultation completed. Revoking practitioner access to personal health record.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  withdrawnReason?: string;
}

