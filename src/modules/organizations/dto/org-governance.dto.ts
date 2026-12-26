import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MemberStatus, OrgStaffRole, ServiceMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsNormalizedEmail,
  IsPakistaniMobileNumber,
  normalizeEmail,
  normalizePakistaniPhone,
} from 'src/common/validators';

export class AddOrgMemberDto {
  @ApiPropertyOptional({ description: 'Organization UUID (optional if user has 1 org)' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ description: 'Email of existing registered user to add or invite' })
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: OrgStaffRole, description: 'Staff role in the organization' })
  @IsEnum(OrgStaffRole)
  staffRole!: OrgStaffRole;

  @ApiPropertyOptional({ description: 'Optional department UUID to assign' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

export class UpdateOrgMemberDto {
  @ApiPropertyOptional({ enum: OrgStaffRole, description: 'New staff role' })
  @IsOptional()
  @IsEnum(OrgStaffRole)
  staffRole?: OrgStaffRole;

  @ApiPropertyOptional({ enum: MemberStatus, description: 'active or suspended (deactivated)' })
  @IsOptional()
  @IsEnum(MemberStatus)
  status?: MemberStatus;

  @ApiPropertyOptional({ description: 'Department UUID (or empty string to unassign)' })
  @IsOptional()
  @IsString()
  departmentId?: string | null;
}

export class AffiliatePractitionerDto {
  @ApiPropertyOptional({ description: 'Organization UUID' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ description: 'Verified practitioner email' })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ description: 'Specialty code override (defaults to practitioner primary)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specialtyCode?: string;

  @ApiPropertyOptional({ description: 'Optional department UUID' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ enum: ServiceMode })
  @IsOptional()
  @IsEnum(ServiceMode)
  serviceMode?: ServiceMode;

  @ApiPropertyOptional({ description: 'Day consultation fee (PKR)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  feeAmount?: number;

  @ApiPropertyOptional({ description: 'Night consultation fee (PKR)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  feeNightAmount?: number;
}

export class UpdatePractitionerAffiliationDto {
  @ApiPropertyOptional({ description: 'Department UUID (or empty string to unassign)' })
  @IsOptional()
  @IsString()
  departmentId?: string | null;

  @ApiPropertyOptional({ description: 'Active status' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateDepartmentDto {
  @ApiPropertyOptional({ description: 'Organization UUID' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiProperty({ description: 'Department name' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ description: 'Short department code' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @ApiPropertyOptional({ description: 'Department description' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateDepartmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateOrgServiceDto {
  @ApiPropertyOptional({ description: 'Organization UUID' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional({ description: 'Department UUID' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiProperty({ description: 'Service name' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ description: 'Service code' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @ApiPropertyOptional({ description: 'Description' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ description: 'Fee amount in PKR' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  feeAmount?: number;
}

export class UpdateOrgServiceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departmentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  feeAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateOrganizationProfileDto {
  @ApiPropertyOptional({ description: 'Organization UUID' })
  @IsOptional()
  @IsUUID()
  organizationId?: string;

  @ApiPropertyOptional({ description: 'Organization name' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional({ description: 'Organization type code (hospital, clinic, lab, etc.)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  typeCode?: string;

  @ApiPropertyOptional({ description: 'Organization contact email' })
  @IsOptional()
  @Transform(({ value }) => normalizeEmail(value))
  @IsNormalizedEmail()
  contactEmail?: string;

  @ApiPropertyOptional({ description: 'Organization contact phone (03XX or +923XX)' })
  @IsOptional()
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  contactPhone?: string;

  @ApiPropertyOptional({ description: 'Street address' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ description: 'City' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;
}
