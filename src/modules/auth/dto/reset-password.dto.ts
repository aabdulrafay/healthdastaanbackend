import { IsNotEmpty, IsString, MinLength, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetPasswordDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001', description: 'User UUID' })
  @IsNotEmpty()
  @IsString()
  userId: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6, description: '6-digit OTP code' })
  @IsNotEmpty()
  @IsString()
  @Length(6, 6)
  code: string;

  @ApiProperty({ example: 'NewSecurePassword123!', minLength: 8, description: 'New password' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  newPassword: string;
}
