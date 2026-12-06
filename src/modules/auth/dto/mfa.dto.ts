import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { RequireAtLeastOne } from 'src/common/validators';
import { UserProfileSummaryDto } from './auth-response.dto';

export class MfaSetupDto {
  @ApiPropertyOptional({
    description: 'Single-purpose MFA enrollment challenge token returned by admin password login',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'mfaToken cannot be empty' })
  mfaToken?: string;
}

export class MfaSetupVerifyDto {
  @ApiProperty({
    description: 'Single-purpose MFA enrollment challenge token returned by admin password login',
  })
  @IsNotEmpty({ message: 'mfaToken is required' })
  @IsString()
  mfaToken: string;

  @ApiProperty({ example: '123456', description: '6-digit TOTP code from authenticator app' })
  @IsNotEmpty({ message: 'code is required' })
  @IsString()
  @Length(6, 6, { message: 'TOTP code must be exactly 6 digits' })
  @Matches(/^\d{6}$/, { message: 'TOTP code must contain only numeric digits' })
  code: string;
}

@RequireAtLeastOne(['code', 'recoveryCode'], {
  message: 'Either code or recoveryCode must be provided',
})
export class MfaChallengeDto {
  @ApiProperty({
    description: 'Single-purpose MFA challenge token returned by admin password login',
  })
  @IsNotEmpty({ message: 'mfaToken is required' })
  @IsString()
  mfaToken: string;

  @ApiPropertyOptional({ example: '123456', description: '6-digit TOTP code from authenticator app' })
  @IsOptional()
  @IsString()
  @Length(6, 6, { message: 'TOTP code must be exactly 6 digits' })
  @Matches(/^\d{6}$/, { message: 'TOTP code must contain only numeric digits' })
  code?: string;

  @ApiPropertyOptional({
    example: 'ABCD-EF12',
    description: 'Single-use recovery code issued during MFA enrollment',
  })
  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  recoveryCode?: string;
}

export class MfaRegenerateRecoveryCodesDto {
  @ApiProperty({
    example: '123456',
    description: 'Fresh 6-digit TOTP code confirming current MFA possession',
  })
  @IsNotEmpty({ message: 'code is required' })
  @IsString()
  @Length(6, 6, { message: 'TOTP code must be exactly 6 digits' })
  @Matches(/^\d{6}$/, { message: 'TOTP code must contain only numeric digits' })
  code: string;
}

export class MfaSetupResponseDto {
  @ApiProperty({
    example: 'otpauth://totp/HealthDastaan:master.admin%40healthdastaan.com?secret=...&issuer=HealthDastaan',
  })
  otpauthUri: string;

  @ApiProperty({ example: '2026-12-06T12:05:00.000Z' })
  expiresAt: string;
}

export class MfaSetupVerifyResponseDto {
  @ApiProperty({ example: true })
  enrolled: boolean;

  @ApiProperty({ type: [String], example: ['ABCD-1234', 'EF56-7890'] })
  recoveryCodes: string[];

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'd9b2d63d-a233-4123-8478-f99a987d6e42' })
  refreshToken: string;

  @ApiProperty({ type: UserProfileSummaryDto })
  user: UserProfileSummaryDto;
}

export class MfaRecoveryCodesResponseDto {
  @ApiProperty({ type: [String], example: ['ABCD-1234', 'EF56-7890'] })
  recoveryCodes: string[];
}
