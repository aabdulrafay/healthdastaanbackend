import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  Matches,
  IsEnum,
  IsDateString,
  IsBoolean,
  Length,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterPatientDto {
  @ApiPropertyOptional({ example: 'patient@example.com' })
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

  @ApiPropertyOptional({ example: 'Fatima Khan' })
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional({ example: 'Fatima' })
  @IsOptional()
  @IsString()
  givenName?: string;

  @ApiPropertyOptional({ example: 'Khan' })
  @IsOptional()
  @IsString()
  familyName?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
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

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'National ID or CNIC for PK',
  })
  @IsOptional()
  @IsString()
  nationalId?: string;

  @ApiPropertyOptional({
    example: '42101-1234567-1',
    description: 'Backwards-compatible CNIC field',
  })
  @IsOptional()
  @IsString()
  cnic?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  acceptedTerms?: boolean;
}
