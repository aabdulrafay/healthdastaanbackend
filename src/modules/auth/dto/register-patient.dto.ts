import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  Matches,
  IsEnum,
  IsDateString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterPatientDto {
  @ApiPropertyOptional({ example: 'patient@example.com' })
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

  @ApiProperty({ example: 'Fatima' })
  @IsNotEmpty()
  @IsString()
  givenName: string;

  @ApiProperty({ example: 'Khan' })
  @IsNotEmpty()
  @IsString()
  familyName: string;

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
    description: 'Raw CNIC (hashed before storage)',
  })
  @IsOptional()
  @Matches(/^[0-9]{5}-[0-9]{7}-[0-9]$/, {
    message: 'CNIC must match XXXXX-XXXXXXX-X format',
  })
  cnic?: string;
}
