import { IsNotEmpty, IsString, IsEnum, Length, IsUUID, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum OtpPurpose {
  VERIFY_ACCOUNT = 'verify_account',
  RESET_PASSWORD = 'reset_password',
}

export class VerifyOtpDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001', description: 'User UUID' })
  @IsNotEmpty({ message: 'userId is required' })
  @IsUUID(4, { message: 'userId must be a valid UUID' })
  userId: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6, description: '6-digit OTP code' })
  @IsNotEmpty({ message: 'code is required' })
  @IsString()
  @Length(6, 6, { message: 'OTP code must be exactly 6 characters' })
  @Matches(/^\d{6}$/, { message: 'OTP code must contain only numeric digits' })
  code: string;

  @ApiProperty({ enum: OtpPurpose, example: OtpPurpose.VERIFY_ACCOUNT })
  @IsNotEmpty({ message: 'purpose is required' })
  @IsEnum(OtpPurpose, { message: 'purpose must be either verify_account or reset_password' })
  purpose: OtpPurpose;
}
