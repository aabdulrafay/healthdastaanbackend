import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  IsEnum,
  IsBoolean,
  IsIn,
  Length,
  Equals,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateOfBirth,
  IsCnicForRegistration,
  IsIssuingCountryForRegistration,
  IsIsoCountryCode,
  IsPassportForRegistration,
  IsNormalizedEmail,
  IsPakistaniMobileNumber,
  IsPersonName,
  IsStrongPassword,
  normalizeEmail,
  normalizeCnic,
  normalizeCountryCode,
  normalizePakistaniPhone,
  normalizePassportNumber,
  normalizeRegistrationIdentifier,
  normalizePersonName,
  RequireAtLeastOne,
} from 'src/common/validators';

@RequireAtLeastOne(['fullName', 'givenName'], {
  message: 'Either fullName or givenName must be provided',
})
@RequireAtLeastOne(['dateOfBirth', 'dob'], {
  message: 'Date of birth (YYYY-MM-DD) is required',
})
export class RegisterPatientDto {
  @ApiProperty({ example: 'patient@example.com' })
  @Transform(({ value }) => normalizeEmail(value))
  @IsNormalizedEmail()
  email: string;

  @ApiProperty({ example: '+923001234567', description: 'Pakistani mobile; accepted input is stored as E.164' })
  @IsNotEmpty({ message: 'Phone number is required' })
  @IsString()
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  phone: string;

  @ApiProperty({
    example: 'StrongPassword123!',
    minLength: 8,
    description: 'Min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special character',
  })
  @IsNotEmpty({ message: 'Password is required' })
  @IsStrongPassword()
  password: string;

  @ApiProperty({ example: 'PK', description: 'ISO 3166-1 alpha-2 country code' })
  @IsNotEmpty({ message: 'nationality_code is required' })
  @IsString()
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
  nationality_code: string;

  @ApiPropertyOptional({ example: 'PK', description: 'CamelCase alias for nationality_code' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
  nationalityCode?: string;

  @ApiPropertyOptional({ example: 'Fatima Khan' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  fullName?: string;

  @ApiPropertyOptional({ example: 'Fatima' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  givenName?: string;

  @ApiPropertyOptional({ example: 'Khan' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  familyName?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsString()
  @IsDateOfBirth()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsString()
  @IsDateOfBirth()
  dob?: string;

  @ApiProperty({
    enum: ['male', 'female', 'other', 'unknown'],
    example: 'female',
  })
  @IsNotEmpty({ message: 'gender is required' })
  @IsEnum(['male', 'female', 'other', 'unknown'], {
    message: 'gender must be male, female, other, or unknown',
  })
  gender: 'male' | 'female' | 'other' | 'unknown';

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'CNIC or 6–9-character passport/foreign national ID',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => normalizeRegistrationIdentifier(value, obj))
  @IsCnicForRegistration()
  @IsPassportForRegistration()
  nationalId?: string;

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'Backwards-compatible CNIC field',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => normalizeRegistrationIdentifier(value, obj))
  @IsCnicForRegistration()
  @IsPassportForRegistration()
  cnic?: string;

  @ApiPropertyOptional({ enum: ['cnic', 'passport', 'foreign_national_id'] })
  @IsOptional()
  @IsIn(['cnic', 'passport', 'foreign_national_id'])
  nationalIdType?: 'cnic' | 'passport' | 'foreign_national_id';

  @ApiPropertyOptional({ example: 'PK', description: 'ISO 3166 alpha-2 issuing country for passport/foreign ID' })
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIssuingCountryForRegistration()
  nationalIdIssuingCountry?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  @Equals(true, { message: 'You must accept the Terms of Service to register' })
  acceptedTerms?: boolean;
}
