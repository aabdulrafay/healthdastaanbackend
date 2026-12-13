import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { OtpPurpose } from './verify-otp.dto';
import { VerificationChannel } from '@prisma/client';
import { IsEmailPhoneOrCnic, normalizeLoginIdentifier } from 'src/common/validators';

export class ResendOtpDto {
  @ApiProperty({
    example: 'patient@example.com',
    description: 'Email, phone number, or CNIC associated with the pending registration or account',
  })
  @IsNotEmpty({ message: 'identifier is required' })
  @IsString()
  @Transform(({ value }) => normalizeLoginIdentifier(value))
  @IsEmailPhoneOrCnic()
  identifier: string;

  @ApiProperty({ enum: ['phone', 'email'], example: 'email' })
  @IsNotEmpty({ message: 'channel is required' })
  @IsEnum(['phone', 'email'], { message: 'channel must be phone or email' })
  channel: VerificationChannel;

  @ApiPropertyOptional({
    enum: OtpPurpose,
    default: OtpPurpose.VERIFY_ACCOUNT,
    example: OtpPurpose.VERIFY_ACCOUNT,
    description: 'OTP verification purpose (verify_account or reset_password)',
  })
  @IsOptional()
  @IsEnum(OtpPurpose, { message: 'purpose must be either verify_account or reset_password' })
  purpose?: OtpPurpose = OtpPurpose.VERIFY_ACCOUNT;
}
