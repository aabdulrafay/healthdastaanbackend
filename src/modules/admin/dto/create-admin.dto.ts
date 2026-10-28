import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  IsArray,
  IsEnum,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';

export class CreateAdminDto {
  @ApiProperty({ example: 'admin.support@healthdastaan.com' })
  @IsNotEmpty()
  @IsEmail()
  email: string;

  @ApiPropertyOptional({ example: '+923001112233' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ example: 'SuperAdminSecret123!', minLength: 8 })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: 'Zainab Ahmed' })
  @IsNotEmpty()
  @IsString()
  fullName: string;

  @ApiProperty({
    enum: AdminRole,
    isArray: true,
    example: [AdminRole.support_admin, AdminRole.verification_admin],
    description: 'Specific admin roles / privileges',
  })
  @IsArray()
  @IsEnum(AdminRole, { each: true })
  roles: AdminRole[];

  @ApiPropertyOptional({ example: false, default: false, description: 'Grants Master Admin powers' })
  @IsOptional()
  @IsBoolean()
  isSuperAdmin?: boolean = false;

  @ApiPropertyOptional({ example: 'Clinical Compliance & Verification' })
  @IsOptional()
  @IsString()
  department?: string;
}

