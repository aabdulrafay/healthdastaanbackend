import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { OtpPurpose } from './verify-otp.dto';

export class ResendOtpDto {
  @ApiProperty({
    example: 'patient@example.com',
    description: 'Email, phone number, or CNIC associated with the pending registration or account',
  })
  @IsNotEmpty({ message: 'identifier is required' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  identifier: string;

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
