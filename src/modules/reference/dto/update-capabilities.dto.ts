import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateCapabilitiesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canPrescribeMedicines?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canOrderLabTests?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canRecordDiagnoses?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canWriteClinicalNotes?: boolean;

  @ApiPropertyOptional({ minLength: 10, maxLength: 1000 })
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}
