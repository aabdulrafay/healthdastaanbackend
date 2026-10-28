import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateFeatureFlagDto {
  @ApiProperty({ example: false, description: 'Whether the feature flag is enabled' })
  @IsNotEmpty()
  @IsBoolean()
  isEnabled: boolean;

  @ApiPropertyOptional({
    example: 'Scheduled system maintenance on registration queue',
    description: 'Reason if disabling flag',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

