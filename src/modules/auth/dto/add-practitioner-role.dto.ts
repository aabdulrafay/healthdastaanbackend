import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  IsPersonName,
  IsIsoCountryCode,
  IsPmdcNumberForAuthority,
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
