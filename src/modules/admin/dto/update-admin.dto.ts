import {
  IsOptional,
  IsString,
  IsArray,
  IsEnum,
  IsBoolean,
  MinLength,
  MaxLength,
  ArrayNotEmpty,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';
import { IsPersonName, normalizePersonName } from 'src/common/validators';

export class UpdateAdminDto {
  @ApiPropertyOptional({ example: 'Zainab Ahmed' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  fullName?: string;

  @ApiPropertyOptional({
    enum: AdminRole,
    isArray: true,
    example: [AdminRole.support_admin, AdminRole.api_control_admin],
    description: 'Updated admin roles / privileges',
  })
  @IsOptional()
  @IsArray({ message: 'roles must be an array of admin roles' })
  @ArrayNotEmpty({ message: 'roles array cannot be empty if provided' })
  @IsEnum(AdminRole, { each: true, message: 'Invalid admin role in array' })
  roles?: AdminRole[];

  @ApiPropertyOptional({ example: false, description: 'Super Admin flag' })
  @IsOptional()
  @IsBoolean({ message: 'isSuperAdmin must be a boolean' })
  isSuperAdmin?: boolean;

  @ApiPropertyOptional({ example: 'Operations & Security' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'department must be at least 2 characters long' })
  department?: string;

  @ApiPropertyOptional({
    enum: ['active', 'deactivated', 'suspended'],
    example: 'active',
    description: 'Account administrative status',
  })
  @IsOptional()
  @IsString()
  status?: 'active' | 'deactivated' | 'suspended';
}

export class UpdateAdminNameDto {
  @ApiProperty({ example: 'Zainab Ahmed', minLength: 2, maxLength: 100 })
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  fullName: string;
}
