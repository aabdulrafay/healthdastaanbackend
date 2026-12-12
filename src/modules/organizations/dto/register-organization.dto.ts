import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IsStrongPassword } from 'src/common/validators';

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
  @IsEmail({}, { message: 'Official email must be a valid email address' })
  @MaxLength(255, { message: 'Official email must not exceed 255 characters' })
  official_email: string;

  @ApiProperty({
    example: '+92518463000',
    description: 'Official telephone / UAN of the organization',
  })
  @IsNotEmpty({ message: 'Phone number is required' })
  @Matches(/^(\+?[1-9]\d{7,14}|03\d{9})$/, {
    message: 'Official phone must be in valid E.164 format (e.g. +92518463000)',
  })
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
  @MinLength(2, { message: 'Admin full name must be at least 2 characters' })
  @MaxLength(100, { message: 'Admin full name must not exceed 100 characters' })
  admin_full_name: string;

  @ApiProperty({
    example: 'zeeshan.haider@shifa.pk',
    description: 'Email address of the organization admin',
  })
  @IsNotEmpty({ message: 'Admin email is required' })
  @IsEmail({}, { message: 'Admin email must be a valid email address' })
  @MaxLength(255, { message: 'Admin email must not exceed 255 characters' })
  admin_email: string;

  @ApiProperty({
    example: '+923001234567',
    description: 'Direct mobile phone of the organization admin',
  })
  @IsNotEmpty({ message: 'Admin phone is required' })
  @IsString()
  @Matches(/^(\+?[1-9]\d{7,14}|03\d{9})$/, {
    message: 'Admin phone must be in valid E.164 format (e.g. +923001234567)',
  })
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
  @Length(2, 2, { message: 'Nationality code must be exactly 2 uppercase letters (e.g. PK)' })
  nationality_code: string;
}
