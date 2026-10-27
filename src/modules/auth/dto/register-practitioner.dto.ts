import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  Matches,
  IsEnum,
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
  @Matches(/^\+92[0-9]{10}$/, {
    message: 'Phone must be a valid Pakistani number (+923XXXXXXXXX)',
  })
  phone?: string;

  @ApiProperty({ example: 'SecurePassword123!', minLength: 8 })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: 'Ali' })
  @IsNotEmpty()
  @IsString()
  givenName: string;

  @ApiProperty({ example: 'Raza' })
  @IsNotEmpty()
  @IsString()
  familyName: string;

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
}
