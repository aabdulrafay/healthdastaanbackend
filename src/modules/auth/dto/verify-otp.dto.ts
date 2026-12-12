import { IsNotEmpty, IsString, IsEnum, Length, IsUUID, Matches, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmailOrPakistaniPhone,
  normalizeEmailOrPakistaniPhone,
  RequireAtLeastOne,
} from 'src/common/validators';
import { VerificationChannel } from '@prisma/client';

export enum OtpPurpose {
  VERIFY_ACCOUNT = 'verify_account',
  RESET_PASSWORD = 'reset_password',
}

@RequireAtLeastOne(['userId', 'challengeId', 'identifier'], {
  message: 'Either userId, challengeId, or identifier must be provided',
})
export class VerifyOtpDto {
  @ApiPropertyOptional({
    example: 'c0000000-0000-4000-8000-000000000001',
    description: 'Pending registration challenge UUID or existing User UUID',
  })
  @IsOptional()
  @IsUUID(4, { message: 'userId must be a valid UUID' })
  userId?: string;

  @ApiPropertyOptional({
    example: 'c0000000-0000-4000-8000-000000000001',
    description: 'Explicit pending registration challenge UUID',
  })
  @IsOptional()
  @IsUUID(4, { message: 'challengeId must be a valid UUID' })
  challengeId?: string;

  @ApiPropertyOptional({
    example: 'patient@example.com',
    description: 'Email or phone number matching the pending OTP challenge',
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => normalizeEmailOrPakistaniPhone(value))
  @IsEmailOrPakistaniPhone()
  identifier?: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6, description: '6-digit OTP code' })
  @IsNotEmpty({ message: 'code is required' })
  @IsString()
  @Length(6, 6, { message: 'OTP code must be exactly 6 characters' })
  @Matches(/^\d{6}$/, { message: 'OTP code must contain only numeric digits' })
  code: string;

  @ApiProperty({ enum: ['phone', 'email'], example: 'phone' })
  @IsNotEmpty({ message: 'channel is required' })
  @IsEnum(['phone', 'email'], { message: 'channel must be phone or email' })
  channel: VerificationChannel;

  @ApiProperty({ enum: OtpPurpose, example: OtpPurpose.VERIFY_ACCOUNT })
  @IsNotEmpty({ message: 'purpose is required' })
  @IsEnum(OtpPurpose, { message: 'purpose must be either verify_account or reset_password' })
  purpose: OtpPurpose;
}
