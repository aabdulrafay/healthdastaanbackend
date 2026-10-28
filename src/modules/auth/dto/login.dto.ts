import { IsNotEmpty, IsString, IsOptional, IsEnum, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'patient@example.com', description: 'User email or phone number' })
  @IsNotEmpty()
  @IsString()
  identifier: string;

  @ApiProperty({ example: 'SecurePassword123!', description: 'Plaintext password' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @ApiPropertyOptional({ example: 'fcm_device_token_abc', description: 'FCM push notification token' })
  @IsOptional()
  @IsString()
  deviceToken?: string;

  @ApiPropertyOptional({ enum: ['android', 'ios', 'web'], example: 'android' })
  @IsOptional()
  @IsEnum(['android', 'ios', 'web'])
  platform?: 'android' | 'ios' | 'web';
}
