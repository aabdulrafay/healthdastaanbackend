import { ApiProperty } from '@nestjs/swagger';

class FeatureFlagActorDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String, nullable: true })
  email: string | null;

  @ApiProperty()
  role: string;
}

export class FeatureFlagResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ enum: ['auth', 'compliance', 'telehealth', 'infrastructure'] })
  category: string;

  @ApiProperty({ enum: ['low', 'medium', 'high', 'critical'] })
  criticality: string;

  @ApiProperty()
  isEnabled: boolean;

  @ApiProperty()
  isProtected: boolean;

  @ApiProperty({ type: String, nullable: true })
  protectedReason: string | null;

  @ApiProperty({ type: [String] })
  affectedApis: string[];

  @ApiProperty({ type: String, nullable: true })
  disabledReason: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  disabledBy: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  disabledAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Recorded time of the active disablement, when available',
  })
  lastToggledAt: string | null;

  @ApiProperty({
    type: FeatureFlagActorDto,
    nullable: true,
    description: 'Recorded actor for the active disablement, when available',
  })
  lastToggledBy: FeatureFlagActorDto | null;

  @ApiProperty({ type: FeatureFlagActorDto, nullable: true })
  disabledByUser: FeatureFlagActorDto | null;
}
