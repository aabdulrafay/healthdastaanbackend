import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  IsEnum,
  IsDateString,
  IsBoolean,
  Length,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum PractitionerCategoryDto {
  psychiatrist = 'psychiatrist',
  clinical_psychologist = 'clinical_psychologist',
  counselling_psychologist = 'counselling_psychologist',
  psychotherapist = 'psychotherapist',
  counselor = 'counselor',
  psychiatric_nurse = 'psychiatric_nurse',
  psychiatric_social_worker = 'psychiatric_social_worker',
  school_counselor = 'school_counselor',
  child_adolescent_specialist = 'child_adolescent_specialist',
  couples_family_therapist = 'couples_family_therapist',
  addiction_counselor = 'addiction_counselor',
  occupational_therapist = 'occupational_therapist',
  general_physician = 'general_physician',
  peer_support_worker = 'peer_support_worker',
}

export class RegisterPractitionerDto {
  @ApiPropertyOptional({ example: 'dr.ali@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ example: 'SecurePassword123!', minLength: 8 })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: 'PK', description: 'ISO 3166-1 alpha-2 country code' })
  @IsNotEmpty()
  @IsString()
  @Length(2, 2, { message: 'nationality_code must be a 2-letter ISO country code' })
  nationality_code: string;

  @ApiPropertyOptional({ example: 'PK', description: 'CamelCase alias for nationality_code' })
  @IsOptional()
  @IsString()
  nationalityCode?: string;

  @ApiPropertyOptional({ example: 'Dr. Ali Raza' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({ example: 'Ali' })
  @IsOptional()
  @IsString()
  givenName?: string;

  @ApiPropertyOptional({ example: 'Raza' })
  @IsOptional()
  @IsString()
  familyName?: string;

  @ApiPropertyOptional({ example: '1985-06-20' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '1985-06-20' })
  @IsOptional()
  @IsDateString()
  dob?: string;

  @ApiPropertyOptional({
    enum: ['male', 'female', 'other', 'unknown'],
    default: 'unknown',
  })
  @IsOptional()
  @IsEnum(['male', 'female', 'other', 'unknown'])
  gender?: 'male' | 'female' | 'other' | 'unknown';

  @ApiProperty({ example: '12345-P', description: 'Medical council registration / license number' })
  @IsNotEmpty()
  @IsString()
  registrationNumber: string;

  @ApiPropertyOptional({ example: 'PMDC', default: 'PMDC' })
  @IsOptional()
  @IsString()
  registrationAuthority?: string;

  @ApiPropertyOptional({ example: 'PK', default: 'PK', description: 'Country of license registration' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  registrationCountry?: string;

  @ApiPropertyOptional({ example: 'PK', description: 'Backwards compatibility alias' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  registration_country?: string;

  @ApiProperty({
    enum: PractitionerCategoryDto,
    example: PractitionerCategoryDto.psychiatrist,
    description: 'Practitioner specialty category',
  })
  @IsNotEmpty()
  @IsEnum(PractitionerCategoryDto)
  category: PractitionerCategoryDto;

  @ApiPropertyOptional({ example: 'MBBS, FCPS (Psychiatry)' })
  @IsOptional()
  @IsString()
  qualification?: string;

  @ApiPropertyOptional({ example: 'Consultant psychiatrist with 10+ years experience.' })
  @IsOptional()
  @IsString()
  bio?: string;

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'National ID or Passport',
  })
  @IsOptional()
  @IsString()
  nationalId?: string;

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'Legacy alias for CNIC/National ID',
  })
  @IsOptional()
  @IsString()
  cnic?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  acceptedTerms?: boolean;
}
