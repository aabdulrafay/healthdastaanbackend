import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';
import { PractitionerCategoryDto } from './register-practitioner.dto';

export class AddPractitionerRoleDto {
  @ApiProperty({ example: '12345-P', description: 'Medical council registration / license number' })
  @IsNotEmpty({ message: 'registrationNumber is required' })
  @IsString()
  @Length(3, 50, { message: 'registrationNumber must be between 3 and 50 characters' })
  registrationNumber: string;

  @ApiPropertyOptional({ example: 'PMDC', default: 'PMDC' })
  @IsOptional()
  @IsString()
  registrationAuthority?: string;

  @ApiPropertyOptional({
    example: 'PK',
    default: 'PK',
    description: 'Country of license registration',
  })
  @IsOptional()
  @IsString()
  @Length(2, 2, { message: 'registrationCountry must be a 2-letter ISO country code' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'registrationCountry must be a valid 2-letter code' })
  registrationCountry?: string;

  @ApiPropertyOptional({ example: 'PK', description: 'Snake case alias for registrationCountry' })
  @IsOptional()
  @IsString()
  @Length(2, 2, { message: 'registration_country must be a 2-letter ISO country code' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'registration_country must be a valid 2-letter code' })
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
  @MinLength(2, { message: 'fullName must be at least 2 characters long' })
  fullName?: string;

  @ApiPropertyOptional({ example: 'Ayesha' })
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'givenName cannot be empty' })
  givenName?: string;

  @ApiPropertyOptional({ example: 'Siddiqui' })
  @IsOptional()
  @IsString()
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
