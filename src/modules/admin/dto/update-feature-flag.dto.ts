import { IsBoolean, IsNotEmpty, IsString, MinLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateFeatureFlagDto {
  @ApiProperty({ example: false, description: 'Whether the feature flag is enabled' })
  @IsNotEmpty({ message: 'isEnabled is required' })
  @IsBoolean({ message: 'isEnabled must be a boolean value' })
  isEnabled: boolean;

  @ApiPropertyOptional({
    example: 'Scheduled system maintenance on registration queue',
    description: 'Mandatory reason when disabling a feature flag',
  })
  @ValidateIf((o) => o.isEnabled === false)
  @IsNotEmpty({ message: 'A reason must be provided when disabling a feature flag' })
  @IsString()
  @MinLength(5, { message: 'Reason must be at least 5 characters long' })
  reason?: string;
}
