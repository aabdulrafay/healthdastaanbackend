import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserProfileSummaryDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'patient' })
  role: string;

  @ApiProperty({ example: 'active' })
  status: string;

  @ApiPropertyOptional({ example: 'patient@example.com' })
  email?: string | null;

  @ApiPropertyOptional({ example: '+923001234567' })
  phone?: string | null;

  @ApiPropertyOptional({ example: 'Fatima' })
  givenName?: string;

  @ApiPropertyOptional({ example: 'Khan' })
  familyName?: string;

  @ApiPropertyOptional({ example: 'p0000000-0000-4000-8000-000000000001' })
  profileId?: string;
}

export class AuthResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'd9b2d63d-a233-4123-8478-f99a987d6e42' })
  refreshToken: string;

  @ApiProperty({ type: UserProfileSummaryDto })
  user: UserProfileSummaryDto;
}

export class RegisterResponseDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001' })
  userId: string;

  @ApiProperty({ example: 'Account created. Verification code sent.' })
  message: string;

  @ApiPropertyOptional({ example: 'patient@example.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  phone?: string;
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
}
