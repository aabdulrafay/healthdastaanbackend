import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  IsEnum,
  IsBoolean,
  Length,
  MinLength,
  MaxLength,
  Equals,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsStrongPassword, RequireAtLeastOne, IsPastDate } from 'src/common/validators';

@RequireAtLeastOne(['fullName', 'givenName'], {
  message: 'Either fullName or givenName must be provided',
})
@RequireAtLeastOne(['dateOfBirth', 'dob'], {
  message: 'Date of birth (YYYY-MM-DD) is required',
})
export class RegisterPatientDto {
  @ApiPropertyOptional({ example: 'patient@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Please provide a valid email address' })
  @MaxLength(255)
  email?: string;

  @ApiProperty({ example: '+923001234567', description: 'Required mobile phone number (E.164 or PK 03XXXXXXXXX)' })
  @IsNotEmpty({ message: 'Phone number is required' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s()-]/g, '') : value))
  @Matches(/^(\+?[1-9]\d{7,14}|03\d{9}|923\d{9})$/, {
    message: 'Phone number must be a valid E.164 or mobile format (e.g. +923001234567)',
  })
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
  @MaxLength(100)
  fullName?: string;

  @ApiPropertyOptional({ example: 'Fatima' })
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'givenName cannot be empty' })
  @MaxLength(100)
  givenName?: string;

  @ApiPropertyOptional({ example: 'Khan' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  familyName?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateOfBirth must be a valid calendar date (YYYY-MM-DD)',
  })
  @IsPastDate(125, { message: 'dateOfBirth must be a valid date in the past within 125 years' })
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dob must be a valid calendar date (YYYY-MM-DD)',
  })
  @IsPastDate(125, { message: 'dob must be a valid date in the past within 125 years' })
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
