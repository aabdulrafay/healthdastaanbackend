import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateContactDto {
  @ApiProperty({ example: 'Fatima Raza', description: 'Contact full name' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'spouse', description: 'Relationship to patient' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  relationship: string;

  @ApiProperty({ example: '+923009998877', description: 'Valid E.164 or 7-15 digit phone number' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\+?[1-9]\d{6,14}$/, {
    message: 'phone must be a valid phone number (7 to 15 digits, optional leading +)',
  })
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
  @MaxLength(120)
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
  @Matches(/^\+?[1-9]\d{6,14}$/, {
    message: 'phone must be a valid phone number (7 to 15 digits, optional leading +)',
  })
  phone?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isEmergency?: boolean;
}
