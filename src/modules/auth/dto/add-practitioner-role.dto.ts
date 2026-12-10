import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  IsDateOfBirth,
  IsPersonName,
  IsIsoCountryCode,
  IsPmdcNumberForAuthority,
  IsQualificationYearAfterDob,
  normalizeCountryCode,
  normalizePersonName,
  normalizeRegistrationAuthority,
  normalizeRegistrationNumber,
} from 'src/common/validators';
import { PractitionerCategoryDto } from './register-practitioner.dto';

export class AddPractitionerRoleDto {
  @ApiProperty({ example: '12345-P', description: 'Medical council registration / license number' })
  @IsNotEmpty({ message: 'registrationNumber is required' })
  @IsString()
  @Transform(({ value, obj }) => normalizeRegistrationNumber(value, obj))
  @IsPmdcNumberForAuthority()
  registrationNumber: string;

  @ApiPropertyOptional({ example: 'PMDC', default: 'PMDC' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeRegistrationAuthority(value))
  registrationAuthority?: string;

  @ApiPropertyOptional({
    example: 'PK',
    default: 'PK',
    description: 'Country of license registration',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
  registrationCountry?: string;

  @ApiPropertyOptional({ example: 'PK', description: 'Snake case alias for registrationCountry' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
  registration_country?: string;

  @ApiProperty({
    enum: PractitionerCategoryDto,
    example: PractitionerCategoryDto.general_physician,
    description: 'Practitioner specialty category',
  })
  @IsNotEmpty({ message: 'category is required' })
  @IsEnum(PractitionerCategoryDto, {
    message: 'Please select a valid practitioner specialty category',
  })
  category: PractitionerCategoryDto;

  @ApiPropertyOptional({ example: 'MBBS, FCPS (Medicine)' })
  @IsOptional()
  @IsString()
  qualification?: string;

  @ApiPropertyOptional({
    example: 'medical_doctor',
    description: 'Reviewed practitioner category reference code',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  categoryReferenceCode?: string;

  @ApiPropertyOptional({
    example: 'BSc (Hons) Human Nutrition and Dietetics',
    description: 'Free-text qualification details required when selecting the Other qualification option',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  otherQualificationText?: string;

  @ApiPropertyOptional({ example: '1985-06-20' })
  @IsOptional()
  @IsString()
  @IsDateOfBirth()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '1985-06-20' })
  @IsOptional()
  @IsString()
  @IsDateOfBirth()
  dob?: string;

  @ApiPropertyOptional({
    example: 2012,
    description: 'Award year; requires dateOfBirth/dob and must be at least 16 years later.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsQualificationYearAfterDob()
  qualificationYear?: number;

  @ApiPropertyOptional({ type: [String], description: 'Qualification reference codes; active reviewed references only.' })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  qualificationCodes?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Specialization reference codes; active reviewed references only.' })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  specializationCodes?: string[];

  @ApiPropertyOptional({ example: 'Experienced primary care physician.' })
  @IsOptional()
  @IsString()
  bio?: string;

  @ApiPropertyOptional({ example: 'Dr. Ayesha Siddiqui' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  fullName?: string;

  @ApiPropertyOptional({ example: 'Ayesha' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  givenName?: string;

  @ApiPropertyOptional({ example: 'Siddiqui' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  familyName?: string;

  @ApiPropertyOptional({
    enum: ['male', 'female', 'other', 'unknown'],
    example: 'female',
  })
  @IsOptional()
  @IsEnum(['male', 'female', 'other', 'unknown'], {
    message: 'gender must be male, female, other, or unknown',
  })
  gender?: 'male' | 'female' | 'other' | 'unknown';
}
