import { IsNotEmpty, IsString, IsEnum, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum OtpPurpose {
  VERIFY_ACCOUNT = 'verify_account',
  RESET_PASSWORD = 'reset_password',
}

export class VerifyOtpDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001', description: 'User UUID' })
  @IsNotEmpty()
  @IsString()
  userId: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6, description: '6-digit OTP code' })
  @IsNotEmpty()
  @IsString()
  @Length(6, 6)
  code: string;

  @ApiProperty({ enum: OtpPurpose, example: OtpPurpose.VERIFY_ACCOUNT })
  @IsEnum(OtpPurpose)
  purpose: OtpPurpose;
}
