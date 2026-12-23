import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, Length, Matches } from 'class-validator';
import {
  IsEmailForContactChannel,
  IsPhoneForContactChannel,
  normalizeEmail,
  normalizePakistaniPhone,
} from 'src/common/validators';

export class PractitionerProfileSummaryDto {
  @ApiProperty({ example: 'd0000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'pending', enum: ['pending', 'approved', 'rejected'] })
  verificationStatus: string;

  @ApiPropertyOptional({ example: 'PMDC-12345', nullable: true })
  registrationNumber?: string | null;

  @ApiPropertyOptional({ example: 'PMDC' })
  registrationAuthority?: string | null;

  @ApiPropertyOptional({ example: true })
  requiresRegistrationNumber?: boolean;

  @ApiProperty({ example: 'psychiatrist' })
  category: string;
}

export class OrganizationMembershipSummaryDto {
  @ApiProperty({ example: '11111111-2222-3333-4444-555555555555' })
  id: string;

  @ApiProperty({ example: 'Shifa International Hospital' })
  name: string;

  @ApiProperty({ example: 'hospital' })
  typeCode: string;

  @ApiProperty({ example: 'owner' })
  role: string;

  @ApiProperty({ example: 'verified' })
  status: string;

  @ApiPropertyOptional({ example: false })
  isIndividual?: boolean;
}

export class ProfileStatusDto {
  @ApiProperty({ enum: ['complete', 'incomplete', 'pending_review'] })
  status: 'complete' | 'incomplete' | 'pending_review';

  @ApiProperty({ type: [String], example: [] })
  missingFields: string[];
}

export class UserProfileSummaryDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: ['patient', 'practitioner'], type: [String] })
  roles: string[];

  @ApiPropertyOptional({ example: 'patient' })
  role?: string;

  @ApiPropertyOptional({ example: 'PK' })
  nationality_code?: string | null;

  @ApiProperty({ example: 'active' })
  status: string;

  @ApiPropertyOptional({ example: 'patient@example.com' })
  email?: string | null;

  @ApiPropertyOptional({ example: '+923001234567' })
  phone?: string | null;

  @ApiPropertyOptional({ example: 'Fatima Khan' })
  fullName?: string | null;

  @ApiPropertyOptional({
    example: '*****-*******-1',
    description: 'Masked identity number for the authenticated user only',
  })
  identityNumberMasked?: string | null;

  @ApiPropertyOptional({ example: 'Fatima' })
  givenName?: string;

  @ApiPropertyOptional({ example: 'Khan' })
  familyName?: string;

  @ApiPropertyOptional({ example: 'p0000000-0000-4000-8000-000000000001' })
  profileId?: string;

  @ApiPropertyOptional({ example: 'p0000000-0000-4000-8000-000000000001' })
  patientId?: string | null;

  @ApiPropertyOptional({ example: 'd0000000-0000-4000-8000-000000000001' })
  practitionerId?: string | null;

  @ApiPropertyOptional({
    type: PractitionerProfileSummaryDto,
    description: 'Practitioner credential approval status if user has a practitioner profile',
  })
  practitioner?: PractitionerProfileSummaryDto | null;

  @ApiPropertyOptional({
    type: Object,
    description: 'Administrator profile summary if user has an admin profile',
  })
  adminProfile?: {
    fullName: string | null;
    department: string | null;
    isSuperAdmin: boolean;
  };

  @ApiPropertyOptional({
    type: [OrganizationMembershipSummaryDto],
    description: 'Organizations user belongs to and their role in each',
  })
  organizations?: OrganizationMembershipSummaryDto[];

  @ApiProperty({ type: ProfileStatusDto })
  profile: ProfileStatusDto;

  @ApiProperty({
    type: Object,
    additionalProperties: { $ref: '#/components/schemas/ProfileStatusDto' },
  })
  profilesByRole: Record<string, ProfileStatusDto>;

  @ApiProperty({ enum: ['phone', 'email'], isArray: true })
  unverifiedChannels: Array<'phone' | 'email'>;
}

export class AuthResponseDto {
  @ApiPropertyOptional({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken?: string;

  @ApiPropertyOptional({ example: 'd9b2d63d-a233-4123-8478-f99a987d6e42' })
  refreshToken?: string;

  @ApiPropertyOptional({ type: UserProfileSummaryDto })
  user?: UserProfileSummaryDto;

  @ApiPropertyOptional({ example: true })
  mfaRequired?: boolean;

  @ApiPropertyOptional({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  mfaToken?: string;

  @ApiPropertyOptional({ example: false })
  enrolled?: boolean;
}

export class RegisterResponseDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001' })
  userId: string;

  @ApiPropertyOptional({ example: 'c0000000-0000-4000-8000-000000000001' })
  challengeId?: string;

  @ApiProperty({ example: 'Verification code sent. Complete OTP verification to activate account.' })
  message: string;

  @ApiProperty({ example: ['patient'], type: [String] })
  roles: string[];

  @ApiPropertyOptional({ example: 'patient@example.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  phone?: string;

  @ApiPropertyOptional({ example: 'phone', enum: ['phone', 'email'] })
  channel?: 'phone' | 'email';

  @ApiPropertyOptional({ example: 60 })
  retryAfterSeconds?: number;

  @ApiProperty({ enum: ['phone', 'email'], isArray: true })
  unverifiedChannels: Array<'phone' | 'email'>;
}

export class TokenRefreshResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'd9b2d63d-a233-4123-8478-f99a987d6e42' })
  refreshToken: string;
}

export class MessageResponseDto {
  @ApiProperty({ example: 'Operation completed successfully' })
  message: string;

  @ApiPropertyOptional({ example: 'c0000000-0000-4000-8000-000000000001' })
  userId?: string;

  @ApiPropertyOptional({ example: ['patient'], type: [String] })
  roles?: string[];

  @ApiPropertyOptional({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  applicationToken?: string;

  @ApiPropertyOptional({ example: 'pending' })
  practitionerStatus?: string;

  @ApiPropertyOptional({ example: '11111111-2222-3333-4444-555555555555' })
  organizationId?: string;

  @ApiPropertyOptional({ example: 60 })
  retryAfterSeconds?: number;

  @ApiPropertyOptional({ enum: ['phone', 'email'], isArray: true })
  unverifiedChannels?: Array<'phone' | 'email'>;
}

export class StartContactVerificationDto {
  @ApiProperty({ enum: ['phone', 'email'], example: 'email' })
  @IsNotEmpty()
  @IsEnum(['phone', 'email'])
  channel: 'phone' | 'email';

  @ApiPropertyOptional({ example: 'new.address@example.com' })
  @IsOptional()
  @IsString()
  @Transform(({ value, obj }) =>
    obj.channel === 'email' ? normalizeEmail(value) : normalizePakistaniPhone(value),
  )
  @IsEmailForContactChannel()
  @IsPhoneForContactChannel()
  newValue?: string;
}

export class ConfirmContactVerificationDto {
  @ApiProperty({ enum: ['phone', 'email'], example: 'email' })
  @IsNotEmpty()
  @IsEnum(['phone', 'email'])
  channel: 'phone' | 'email';

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6 })
  @IsNotEmpty()
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code: string;
}

export class SwitchRoleResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'practitioner' })
  activeRole: string;

  @ApiProperty({ example: ['patient', 'practitioner'], type: [String] })
  roles: string[];

  @ApiProperty({ type: UserProfileSummaryDto })
  user: UserProfileSummaryDto;
}

export class AddPractitionerRoleResponseDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001' })
  userId: string;

  @ApiProperty({ example: 'd0000000-0000-4000-8000-000000000001' })
  practitionerId: string;

  @ApiProperty({ example: 'pending', enum: ['pending', 'approved', 'rejected'] })
  verificationStatus: string;

  @ApiProperty({ example: ['patient'], type: [String] })
  roles: string[];

  @ApiProperty({
    example:
      'Practitioner application submitted. Only patient role remains active until administrator approval.',
  })
  message: string;
}
