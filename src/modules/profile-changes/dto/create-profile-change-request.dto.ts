import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class CreateProfileChangeRequestDto {
  @ApiProperty({
    enum: [
      'full_name',
      'identity_number',
      'date_of_birth',
      'sex',
      'category',
      'registration_authority',
      'registration_number',
      'qualifications',
      'specializations',
      'type',
    ],
  })
  @IsString()
  @IsIn([
    'full_name',
    'identity_number',
    'date_of_birth',
    'sex',
    'category',
    'registration_authority',
    'registration_number',
    'qualifications',
    'specializations',
    'type',
  ])
  field: string;

  @ApiProperty({ description: 'Requested value; identity_number is encrypted before storage.' })
  @Allow()
  newValue: unknown;

  @ApiProperty({ minLength: 3, maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @Length(3, 1000)
  reason: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Supporting document reference or credential ID.' })
  @IsOptional()
  @IsUUID()
  supportingDocumentId?: string;
}

export class ReviewProfileChangeRequestDto {
  @ApiProperty({ minLength: 3, maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @Length(3, 1000)
  note: string;
}
