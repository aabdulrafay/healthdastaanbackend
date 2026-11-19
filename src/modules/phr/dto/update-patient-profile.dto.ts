import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum, MaxLength, MinLength, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import { Gender } from '@prisma/client';

export class UpdatePatientProfileDto {
  @ApiPropertyOptional({ example: 'Muhammad', description: 'Patient legal given name' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  givenName?: string;

  @ApiPropertyOptional({ example: 'Ali', description: 'Patient family or surname' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  familyName?: string;

  @ApiPropertyOptional({ example: '1990-05-15', description: 'Date of birth (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dob must be formatted as YYYY-MM-DD' })
  dob?: string;

  @ApiPropertyOptional({
    enum: Gender,
    example: Gender.male,
    description: 'Administrative biological gender',
  })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @ApiPropertyOptional({ example: 'B+', description: 'ABO and Rh blood group' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  @Matches(/^(A|B|AB|O)[+-]$/, {
    message: 'bloodType must be a valid ABO/Rh type (e.g. A+, B-, O+, AB+)',
  })
  bloodType?: string;
}
