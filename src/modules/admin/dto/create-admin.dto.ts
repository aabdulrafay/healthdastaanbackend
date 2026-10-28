import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  IsArray,
  ArrayNotEmpty,
  IsEnum,
  IsBoolean,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { IsStrongPassword } from 'src/common/validators';

export class CreateAdminDto {
  @ApiProperty({ example: 'admin.support@healthdastaan.com' })
  @IsNotEmpty({ message: 'email is required' })
  @IsEmail({}, { message: 'Please provide a valid admin email address' })
  email: string;

  @ApiPropertyOptional({ example: '+923001112233' })
  @IsOptional()
  @IsString()
  @Matches(/^(\+?[1-9]\d{7,14}|03\d{9})$/, {
    message: 'phone must be a valid E.164 or mobile format',
  })
  phone?: string;

  @ApiProperty({
    example: 'SuperAdminSecret123!',
    minLength: 8,
    description: 'Min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special character',
  })
  @IsNotEmpty({ message: 'password is required' })
  @IsStrongPassword()
  password: string;

  @ApiProperty({ example: 'Zainab Ahmed' })
  @IsNotEmpty({ message: 'fullName is required' })
  @IsString()
  @MinLength(2, { message: 'fullName must be at least 2 characters long' })
  fullName: string;

  @ApiProperty({
    enum: AdminRole,
    isArray: true,
    example: [AdminRole.support_admin, AdminRole.verification_admin],
    description: 'Specific admin roles / privileges',
  })
  @IsArray({ message: 'roles must be an array of admin roles' })
  @ArrayNotEmpty({ message: 'At least one admin role must be specified' })
  @IsEnum(AdminRole, { each: true, message: 'Invalid admin role in array' })
  roles: AdminRole[];

  @ApiPropertyOptional({ example: false, default: false, description: 'Grants Master Admin powers' })
  @IsOptional()
  @IsBoolean()
  isSuperAdmin?: boolean = false;

  @ApiPropertyOptional({ example: 'Clinical Compliance & Verification' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'department must be at least 2 characters long' })
  department?: string;
}
