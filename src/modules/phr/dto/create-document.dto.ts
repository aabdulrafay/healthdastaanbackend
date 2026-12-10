import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsEnum, IsOptional, IsUUID, IsString, MaxLength } from 'class-validator';
import { DocumentType } from '@prisma/client';

export class CreateDocumentDto {
  @ApiProperty({
    enum: DocumentType,
    example: DocumentType.lab_report,
    description: 'Clinical document category',
  })
  @IsNotEmpty()
  @IsEnum(DocumentType)
  docType: DocumentType;

  @ApiPropertyOptional({
    example: 'Complete Blood Count (CBC) Report',
    description: 'Clinical document title, independent of the original file name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({
    example: 'Complete Blood Count (CBC) and Lipid Profile Report',
    description: 'Brief clinical document description',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    example: 'a0000000-0000-4000-8000-000000000001',
    description: 'Associated encounter UUID',
  })
  @IsOptional()
  @IsUUID('4')
  encounterId?: string;
}
