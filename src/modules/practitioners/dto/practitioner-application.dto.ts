import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  IsPmdcNumberForAuthority,
  normalizeRegistrationAuthority,
  normalizeRegistrationNumber,
} from 'src/common/validators';

export const ALLOWED_PRACTITIONER_CREDENTIAL_DOC_TYPES = [
  'pmdc_license',
  'mbbs_degree',
  'postgrad_degree',
  'membership_certificate',
  'training_certificate',
  'cnic_copy',
  'license',
  'degree',
  'cnic_front',
  'cnic_back',
  'national_id',
  'experience_letter',
  'other',
] as const;

export class UploadPractitionerCredentialDto {
  @ApiPropertyOptional({
    example: 'pmdc_license',
    enum: ALLOWED_PRACTITIONER_CREDENTIAL_DOC_TYPES,
    default: 'pmdc_license',
  })
  @IsOptional()
  @IsString()
  @IsIn(ALLOWED_PRACTITIONER_CREDENTIAL_DOC_TYPES)
  docType?: string;
}

export class ResubmitPractitionerApplicationDto {
  @ApiPropertyOptional({ example: 'PMC-123456-P' })
  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => normalizeRegistrationNumber(value, obj))
  @IsPmdcNumberForAuthority()
  @MinLength(2)
  @MaxLength(64)
  registrationNumber?: string;

  @ApiPropertyOptional({ example: 'PMDC' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeRegistrationAuthority(value))
  @MaxLength(100)
  licensingAuthority?: string;

  @ApiPropertyOptional({ example: 'MBBS, FCPS' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  qualification?: string;

  @ApiPropertyOptional({ example: 'Updated license document attached.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bio?: string;
}
