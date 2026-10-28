import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  IsEnum,
  IsDateString,
  IsBoolean,
  Length,
  MinLength,
  Equals,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsStrongPassword,
  RequireAtLeastOne,
  IsPastDate,
} from 'src/common/validators';

@RequireAtLeastOne(['email', 'phone'], {
  message: 'Either email or phone number must be provided for registration',
})
@RequireAtLeastOne(['fullName', 'givenName'], {
  message: 'Either fullName or givenName must be provided',
})
export class RegisterPatientDto {
  @ApiPropertyOptional({ example: 'patient@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Please provide a valid email address' })
  email?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @IsString()
  @Matches(/^(\+?[1-9]\d{7,14}|03\d{9})$/, {
    message: 'Phone number must be a valid E.164 or mobile format (e.g. +923001234567)',
  })
  phone?: string;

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
  @Length(2, 2, { message: 'nationality_code must be a 2-letter ISO country code' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'nationality_code must be a valid 2-letter code' })
  nationality_code: string;

  @ApiPropertyOptional({ example: 'PK', description: 'CamelCase alias for nationality_code' })
  @IsOptional()
  @IsString()
  @Length(2, 2, { message: 'nationalityCode must be a 2-letter ISO country code' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'nationalityCode must be a valid 2-letter code' })
  nationalityCode?: string;

  @ApiPropertyOptional({ example: 'Fatima Khan' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'fullName must be at least 2 characters long' })
  fullName?: string;

  @ApiPropertyOptional({ example: 'Fatima' })
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'givenName cannot be empty' })
  givenName?: string;

  @ApiPropertyOptional({ example: 'Khan' })
  @IsOptional()
  @IsString()
  familyName?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsDateString({}, { message: 'dateOfBirth must be a valid ISO date string (YYYY-MM-DD)' })
  @IsPastDate(125, { message: 'dateOfBirth must be a valid date in the past within 125 years' })
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsDateString({}, { message: 'dob must be a valid ISO date string (YYYY-MM-DD)' })
  @IsPastDate(125, { message: 'dob must be a valid date in the past within 125 years' })
  dob?: string;

  @ApiPropertyOptional({
    enum: ['male', 'female', 'other', 'unknown'],
    default: 'unknown',
  })
  @IsOptional()
  @IsEnum(['male', 'female', 'other', 'unknown'], {
    message: 'gender must be male, female, other, or unknown',
  })
  gender?: 'male' | 'female' | 'other' | 'unknown';

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'National ID or CNIC for PK',
  })
  @IsOptional()
  @IsString()
  @Length(4, 30, { message: 'nationalId must be between 4 and 30 characters' })
  nationalId?: string;

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'Backwards-compatible CNIC field',
  })
  @IsOptional()
  @IsString()
  @Length(4, 30, { message: 'cnic must be between 4 and 30 characters' })
  cnic?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  @Equals(true, { message: 'You must accept the Terms of Service to register' })
  acceptedTerms?: boolean;
}
