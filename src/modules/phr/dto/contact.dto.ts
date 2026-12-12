import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  IsPakistaniMobileNumber,
  IsPersonName,
  normalizePakistaniPhone,
  normalizePersonName,
} from 'src/common/validators';

export class CreateContactDto {
  @ApiProperty({ example: 'Fatima Raza', description: 'Contact full name' })
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  name: string;

  @ApiProperty({ example: 'spouse', description: 'Relationship to patient' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  relationship: string;

  @ApiProperty({ example: '0300-9998877', description: 'Pakistani mobile number; stored in E.164 format' })
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  phone: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isEmergency?: boolean;
}

export class UpdateContactDto {
  @ApiPropertyOptional({ example: 'Fatima Raza' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  name?: string;

  @ApiPropertyOptional({ example: 'mother' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  relationship?: string;

  @ApiPropertyOptional({ example: '+923009998877' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  phone?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isEmergency?: boolean;
}
