import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEnum,
  IsBoolean,
  Length,
  MaxLength,
  Matches,
  Equals,
  IsIn,
  IsInt,
  IsArray,
  ArrayNotEmpty,
  ArrayUnique,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateOfBirth,
  IsQualificationYearAfterDob,
  IsCnicForRegistration,
  IsIssuingCountryForRegistration,
  IsIsoCountryCode,
  IsPmdcNumberForAuthority,
  IsPassportForRegistration,
  IsNormalizedEmail,
  IsPakistaniMobileNumber,
  IsPersonName,
  IsPmdcRegistrationNumber,
  IsStrongPassword,
  normalizeEmail,
  normalizeCountryCode,
  normalizePakistaniPhone,
  normalizePersonName,
  normalizePmdcNumber,
  normalizeRegistrationAuthority,
  normalizeRegistrationNumber,
  normalizeRegistrationIdentifier,
  RequireAtLeastOne,
} from 'src/common/validators';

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

@RequireAtLeastOne(['fullName', 'givenName'], {
  message: 'Either fullName or givenName must be provided',
})
export class RegisterPractitionerDto {
  @ApiProperty({ example: 'dr.ali@example.com' })
  @Transform(({ value }) => normalizeEmail(value))
  @IsNormalizedEmail()
  email: string;

  @ApiProperty({ example: '+923001234567', description: 'Pakistani mobile; accepted input is stored as E.164' })
  @IsString()
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  phone: string;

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
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
  nationality_code: string;

  @ApiPropertyOptional({ example: 'PK', description: 'CamelCase alias for nationality_code' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
  nationalityCode?: string;

  @ApiPropertyOptional({ example: 'Dr. Ali Raza' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  fullName?: string;

  @ApiPropertyOptional({ example: 'Ali' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  givenName?: string;

  @ApiPropertyOptional({ example: 'Raza' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  familyName?: string;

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

  @ApiPropertyOptional({ example: 'PK', description: 'Backwards compatibility alias' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIsoCountryCode()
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

  @ApiPropertyOptional({ example: 2012, description: 'Award year; requires dateOfBirth and must be at least 16 years later.' })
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
  @Transform(({ value, obj }) => normalizeRegistrationIdentifier(value, obj))
  @IsCnicForRegistration()
  @IsPassportForRegistration()
  nationalId?: string;

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'Legacy alias for CNIC/National ID',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) => normalizeRegistrationIdentifier(value, obj))
  @IsCnicForRegistration()
  @IsPassportForRegistration()
  cnic?: string;

  @ApiPropertyOptional({ enum: ['cnic', 'passport', 'foreign_national_id'] })
  @IsOptional()
  @IsIn(['cnic', 'passport', 'foreign_national_id'])
  nationalIdType?: 'cnic' | 'passport' | 'foreign_national_id';

  @ApiPropertyOptional({ example: 'PK', description: 'ISO 3166 alpha-2 issuing country for passport/foreign ID' })
  @Transform(({ value }) => normalizeCountryCode(value))
  @IsIssuingCountryForRegistration()
  nationalIdIssuingCountry?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  @Equals(true, { message: 'You must accept the Terms of Service to register' })
  acceptedTerms?: boolean;
}
