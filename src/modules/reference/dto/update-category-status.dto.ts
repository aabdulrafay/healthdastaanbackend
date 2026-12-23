import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateCategoryStatusDto {
  @ApiProperty({ description: 'Whether the practitioner category is open for registration and profile updates' })
  @IsBoolean()
  active: boolean;

  @ApiProperty({ minLength: 10, maxLength: 1000 })
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}
