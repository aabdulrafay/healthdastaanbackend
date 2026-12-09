import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  MinLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { PractitionerCategory, ServiceMode } from '@prisma/client';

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
  @IsOptional()
  @IsNumber()
  @Min(0)
  feeAmount?: number;

  @ApiPropertyOptional({ example: 3500, description: 'Consultation fee for night slots (22:00-06:00 Asia/Karachi)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  feeNightAmount?: number;

  @ApiPropertyOptional({ example: 'PKR' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  feeCurrency?: string;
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
