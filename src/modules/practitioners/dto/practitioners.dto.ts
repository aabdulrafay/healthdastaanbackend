import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { PractitionerCategory, ServiceMode } from '@prisma/client';
import { IsPkrCurrency, IsWholePkrFee } from 'src/common/validators';

export class UpdatePractitionerProfileDto {
  @ApiPropertyOptional({ example: 'Consultant psychiatrist with 10 years of experience.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bio?: string;

  @ApiPropertyOptional({ example: 'MBBS, FCPS (Psychiatry)' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  qualification?: string;

  @ApiPropertyOptional({ example: 'Street 12, F-7/3, Islamabad' })
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  practiceAddress?: string;

  @ApiPropertyOptional({ example: ['English', 'Urdu'], type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  languages?: string[];

  @ApiPropertyOptional({ enum: ServiceMode })
  @IsOptional()
  @IsEnum(ServiceMode)
  serviceMode?: ServiceMode;

  @ApiPropertyOptional({ example: 2500 })
  @ValidateIf((_object, value) => value !== undefined)
  @IsWholePkrFee()
  feeAmount?: number;

  @ApiPropertyOptional({ example: 3500, description: 'Consultation fee for night slots (22:00-06:00 Asia/Karachi)' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsWholePkrFee()
  feeNightAmount?: number;

  @ApiPropertyOptional({ example: 'PKR' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsPkrCurrency()
  feeCurrency?: 'PKR';

  @ApiPropertyOptional({ example: 'psychiatrist' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  categoryReferenceCode?: string;

  @ApiPropertyOptional({ example: 'PMDC' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  registrationAuthority?: string;

  @ApiPropertyOptional({ example: '12345-P' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  registrationNumber?: string;

  @ApiPropertyOptional({ example: 'General Psychiatry' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  specialtyCode?: string;
}

export class QueryDirectoryPractitionersDto {
  @ApiPropertyOptional({ enum: PractitionerCategory })
  @IsOptional()
  @IsEnum(PractitionerCategory)
  category?: PractitionerCategory;

  @ApiPropertyOptional({ example: 'Urdu' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  language?: string;

  @ApiPropertyOptional({ enum: ServiceMode })
  @IsOptional()
  @IsEnum(ServiceMode)
  mode?: ServiceMode;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateClinicDto {
  @ApiProperty({ example: 'Islamabad Mental Wellness Clinic' })
  @IsString()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ example: 'Islamabad' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ example: 'F-7 Markaz, Street 12' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  contactPhone?: string;
}
