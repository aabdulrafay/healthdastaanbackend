import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  IsNormalizedEmail,
  IsPakistaniMobileNumber,
  IsPersonName,
  IsStrongPassword,
  IsIsoCountryCode,
  normalizeEmail,
  normalizeCountryCode,
  normalizePakistaniPhone,
  normalizePersonName,
} from 'src/common/validators';

export class RegisterOrganizationDto {
  @ApiProperty({
    example: 'Shifa International Hospital',
    description: 'Legal name of the organization',
  })
  @IsNotEmpty({ message: 'Organization name is required' })
  @IsString({ message: 'Organization name must be a string' })
  @MinLength(2, { message: 'Organization name must be at least 2 characters' })
  @MaxLength(255, { message: 'Organization name must not exceed 255 characters' })
  name: string;

  @ApiProperty({
    example: 'hospital',
    enum: ['hospital', 'clinic', 'laboratory', 'other'],
    description: 'Category or facility type of the organization',
  })
  @IsNotEmpty({ message: 'Organization type code is required' })
  @IsIn(['hospital', 'clinic', 'laboratory', 'other'], {
    message: 'type_code must be one of: hospital, clinic, laboratory, other',
  })
  type_code: string;

  @ApiProperty({
    example: 'info@shifa.pk',
    description: 'Official contact email of the organization',
  })
  @IsNotEmpty({ message: 'Official email is required' })
  @Transform(({ value }) => normalizeEmail(value))
  @IsNormalizedEmail()
  official_email: string;

  @ApiProperty({
    example: '0300-1234567',
    description: 'Pakistani mobile number; stored in E.164 format',
  })
  @IsNotEmpty({ message: 'Phone number is required' })
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  phone: string;

  @ApiPropertyOptional({
    example: 'Pitras Bukhari Road, H-8/4, Islamabad',
    description: 'Physical address',
  })
  @IsOptional()
  @IsString({ message: 'Address must be a string' })
  @MaxLength(500, { message: 'Address must not exceed 500 characters' })
  address?: string;

  @ApiPropertyOptional({
    example: 'IHRA-2023-8841',
    description: 'Healthcare regulatory license/registration number',
  })
  @IsOptional()
  @IsString({ message: 'Registration number must be a string' })
  @MaxLength(100, { message: 'Registration number must not exceed 100 characters' })
  registration_number?: string;

  @ApiProperty({
    example: 'Dr. Zeeshan Haider',
    description: 'Full name of the organization administrator',
  })
  @IsNotEmpty({ message: 'Admin full name is required' })
  @IsString({ message: 'Admin full name must be a string' })
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  admin_full_name: string;

  @ApiProperty({
    example: 'zeeshan.haider@shifa.pk',
    description: 'Email address of the organization admin',
  })
  @IsNotEmpty({ message: 'Admin email is required' })
  @Transform(({ value }) => normalizeEmail(value))
  @IsNormalizedEmail()
  admin_email: string;

  @ApiProperty({
    example: '03001234567',
    description: 'Pakistani mobile number; stored in E.164 format',
  })
  @IsNotEmpty({ message: 'Admin phone is required' })
  @IsString()
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  admin_phone: string;

  @ApiProperty({
    example: 'AdminSecret!2026',
    description:
      'Strong password: 8-128 chars, at least 1 uppercase, 1 lowercase, 1 digit, 1 special character',
  })
  @IsNotEmpty({ message: 'Admin password is required' })
  @IsStrongPassword()
  admin_password: string;

  @ApiProperty({
    example: 'PK',
    description: 'ISO 3166-1 alpha-2 country code of the administrator',
  })
  @IsNotEmpty({ message: 'Nationality code is required' })
  @IsString({ message: 'Nationality code must be a string' })
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
  nationality_code: string;
}
