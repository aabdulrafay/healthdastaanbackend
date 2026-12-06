import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEnum,
  IsBoolean,
  Length,
  MinLength,
  MaxLength,
  Matches,
  Equals,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsStrongPassword, RequireAtLeastOne, IsPastDate } from 'src/common/validators';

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

@RequireAtLeastOne(['email', 'phone'], {
  message: 'Either email or phone number must be provided for registration',
})
@RequireAtLeastOne(['fullName', 'givenName'], {
  message: 'Either fullName or givenName must be provided',
})
export class RegisterPractitionerDto {
  @ApiPropertyOptional({ example: 'dr.ali@example.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Please provide a valid email address' })
  email?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s()-]/g, '') : value))
  @Matches(/^(\+?[1-9]\d{7,14}|03\d{9}|923\d{9})$/, {
    message: 'Phone number must be a valid E.164 or mobile format (e.g. +923001234567)',
  })
  phone?: string;

  @ApiProperty({
    example: 'StrongPassword123!',
    minLength: 8,
    description: 'Min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special character',
  })
  @IsNotEmpty({ message: 'Password is required' })
  @IsStrongPassword()
  password: string;

  @ApiProperty({ example: 'PK', description: 'ISO 3166-1 alpha-2 country code' })
  @IsNotEmpty({ message: 'nationality_code is required' })
  @IsString()
  @Length(2, 2, { message: 'nationality_code must be a 2-letter ISO country code' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'nationality_code must be a valid 2-letter code' })
  nationality_code: string;

  @ApiPropertyOptional({ example: 'PK', description: 'CamelCase alias for nationality_code' })
  @IsOptional()
  @IsString()
  @Length(2, 2, { message: 'nationalityCode must be a 2-letter ISO country code' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'nationalityCode must be a valid 2-letter code' })
  nationalityCode?: string;

  @ApiPropertyOptional({ example: 'Dr. Ali Raza' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'fullName must be at least 2 characters long' })
  @MaxLength(100)
  fullName?: string;

  @ApiPropertyOptional({ example: 'Ali' })
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'givenName cannot be empty' })
  @MaxLength(100)
  givenName?: string;

  @ApiPropertyOptional({ example: 'Raza' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  familyName?: string;

  @ApiPropertyOptional({ example: '1985-06-20' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dateOfBirth must be a valid calendar date (YYYY-MM-DD)',
  })
  @IsPastDate(125, { message: 'dateOfBirth must be a valid date in the past within 125 years' })
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '1985-06-20' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dob must be a valid calendar date (YYYY-MM-DD)',
  })
  @IsPastDate(125, { message: 'dob must be a valid date in the past within 125 years' })
  dob?: string;

  @ApiPropertyOptional({
    enum: ['male', 'female', 'other', 'unknown'],
    default: 'unknown',
  })
  @IsOptional()
  @IsEnum(['male', 'female', 'other', 'unknown'], {
    message: 'gender must be male, female, other, or unknown',
  })
  gender?: 'male' | 'female' | 'other' | 'unknown';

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

  @ApiPropertyOptional({ example: 'PK', description: 'Backwards compatibility alias' })
  @IsOptional()
  @IsString()
  @Length(2, 2, { message: 'registration_country must be a 2-letter ISO country code' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'registration_country must be a valid 2-letter code' })
  registration_country?: string;

  @ApiProperty({
    enum: PractitionerCategoryDto,
    example: PractitionerCategoryDto.psychiatrist,
    description: 'Practitioner specialty category',
  })
  @IsNotEmpty({ message: 'category is required' })
  @IsEnum(PractitionerCategoryDto, {
    message: 'Please select a valid practitioner specialty category',
  })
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
  @Length(4, 30, { message: 'nationalId must be between 4 and 30 characters' })
  nationalId?: string;

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'Legacy alias for CNIC/National ID',
  })
  @IsOptional()
  @IsString()
  @Length(4, 30, { message: 'cnic must be between 4 and 30 characters' })
  cnic?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  @Equals(true, { message: 'You must accept the Terms of Service to register' })
  acceptedTerms?: boolean;
}
