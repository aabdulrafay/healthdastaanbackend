import { ApiProperty } from '@nestjs/swagger';

class StagedOrganizationDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  type_code: string;

  @ApiProperty({ enum: ['pending'] })
  status: 'pending';

  @ApiProperty({ format: 'email' })
  official_email: string;

  @ApiProperty()
  phone: string;
}

class StagedOrganizationOwnerDto {
  @ApiProperty({ format: 'email' })
  email: string;

  @ApiProperty()
  full_name: string;

  @ApiProperty({ enum: ['owner'] })
  role: 'owner';
}

export class OrganizationRegistrationResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Opaque reference to the staged OTP challenge' })
  challengeId: string;

  @ApiProperty({ format: 'uuid', description: 'Compatibility alias for challengeId' })
  userId: string;

  @ApiProperty({ enum: ['phone', 'email'], isArray: true })
  unverifiedChannels: Array<'phone' | 'email'>;

  @ApiProperty({ type: 'integer', example: 600, description: 'Challenge lifetime in seconds' })
  expiresIn: number;

  @ApiProperty({ type: 'integer', example: 60, description: 'Resend cooldown in seconds' })
  retryAfterSeconds: number;

  @ApiProperty({ type: StagedOrganizationDto })
  organization: StagedOrganizationDto;

  @ApiProperty({ type: StagedOrganizationOwnerDto })
  admin: StagedOrganizationOwnerDto;

  @ApiProperty()
  message: string;
}
