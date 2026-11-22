import { IsNotEmpty, IsString, Length, IsUUID, Matches, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsStrongPassword } from 'src/common/validators';

export class ResetPasswordDto {
  @ApiPropertyOptional({ example: 'c0000000-0000-4000-8000-000000000001', description: 'User UUID' })
  @IsOptional()
  @IsUUID(4, { message: 'userId must be a valid UUID' })
  userId?: string;

  @ApiPropertyOptional({ example: 'user@example.com', description: 'Registered email or phone number' })
  @IsOptional()
  @IsString()
  identifier?: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6, description: '6-digit OTP code' })
  @IsNotEmpty({ message: 'code is required' })
  @IsString()
  @Length(6, 6, { message: 'OTP code must be exactly 6 characters' })
  @Matches(/^\d{6}$/, { message: 'OTP code must contain only numeric digits' })
  code: string;

  @ApiProperty({ example: 'NewSecurePassword123!', minLength: 8, description: 'New password' })
  @IsNotEmpty({ message: 'newPassword is required' })
  @IsStrongPassword()
  newPassword: string;
}
