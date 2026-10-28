import { IsOptional, IsString, IsArray, IsEnum, IsBoolean } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { AdminRole } from '@prisma/client';

export class UpdateAdminDto {
  @ApiPropertyOptional({ example: 'Zainab Ahmed' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({
    enum: AdminRole,
    isArray: true,
    example: [AdminRole.support_admin, AdminRole.api_control_admin],
    description: 'Updated admin roles / privileges',
  })
  @IsOptional()
  @IsArray()
  @IsEnum(AdminRole, { each: true })
  roles?: AdminRole[];

  @ApiPropertyOptional({ example: false, description: 'Super Admin flag' })
  @IsOptional()
  @IsBoolean()
  isSuperAdmin?: boolean;

  @ApiPropertyOptional({ example: 'Operations & Security' })
  @IsOptional()
  @IsString()
  department?: string;
}

