import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString, MaxLength } from 'class-validator';
import { DocumentStatus } from '@prisma/client';

export class UpdateDocumentDto {
  @ApiPropertyOptional({ example: 'Corrected the title after reviewing the uploaded report' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({
    enum: DocumentStatus,
    example: DocumentStatus.superseded,
    description: 'Updated document status (e.g. superseded by newer report)',
  })
  @IsOptional()
  @IsEnum(DocumentStatus)
  status?: DocumentStatus;

  @ApiPropertyOptional({
    example: 'Updated CBC Lab Report',
    description: 'Clinical document title, independent of the original file name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({
    example: 'Superseded by updated lab report from Chughtai Lab on 2026-11-12',
    description: 'Updated description or revision notes',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
