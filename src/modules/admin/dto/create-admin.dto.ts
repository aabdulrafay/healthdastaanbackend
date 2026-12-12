import {
  IsString,
  IsNotEmpty,
  MinLength,
  MaxLength,
  IsArray,
  IsEnum,
  IsBoolean,
  IsOptional,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import {
  IsNormalizedEmail,
  IsPakistaniMobileNumber,
  IsPersonName,
  normalizeEmail,
  normalizePakistaniPhone,
  normalizePersonName,
} from 'src/common/validators';

export class CreateAdminDto {
  @ApiProperty({ example: 'Zainab Ahmed' })
  @IsString({ message: 'fullName must be a string' })
  @IsNotEmpty({ message: 'fullName is required' })
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  fullName: string;

  @ApiProperty({ example: 'admin.support@healthdastaan.com' })
  @Transform(({ value }) => normalizeEmail(value))
  @IsNormalizedEmail()
  @IsNotEmpty({ message: 'email is required' })
  email: string;

  @ApiProperty({
    example: 'SuperAdminSecret123!',
    minLength: 8,
    description: 'Password must be 8+ chars with uppercase, lowercase, number, and symbol',
  })
  @IsString({ message: 'password must be a string' })
  @IsNotEmpty({ message: 'password is required' })
  @MinLength(8, { message: 'password must be at least 8 characters long' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/, {
    message: 'Password must be 8+ chars with uppercase, lowercase, number, and symbol',
  })
  password: string;

  @ApiProperty({
    enum: AdminRole,
    isArray: true,
    example: [AdminRole.support_admin, AdminRole.verification_admin],
    description: 'Specific admin roles / privileges',
  })
  @IsArray({ message: 'roles must be an array of admin roles' })
  @IsEnum(AdminRole, { each: true, message: 'Invalid admin role in array' })
  roles: AdminRole[];

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Grants Master Admin powers',
  })
  @IsBoolean()
  @IsOptional()
  isSuperAdmin?: boolean = false;

  @ApiPropertyOptional({ example: 'Clinical Compliance & Verification' })
  @IsString({ message: 'department must be a string' })
  @IsOptional()
  @MaxLength(100, { message: 'department must not exceed 100 characters' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  department?: string;

  @ApiPropertyOptional({ example: '+923001112233' })
  @IsString({ message: 'phone must be a string' })
  @IsOptional()
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  phone?: string;
}
