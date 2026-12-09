import { IsNotEmpty, IsString, IsOptional, IsEnum, MinLength, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsLoginIdentifier, normalizeLoginIdentifier } from 'src/common/validators';

export class LoginDto {
  @ApiProperty({
    example: 'patient@example.com',
    description: 'User email, phone number (+923XXXXXXXXX), or Pakistani CNIC (12345-1234567-1)',
  })
  @IsNotEmpty({ message: 'Email, phone number, or CNIC is required' })
  @IsString()
  @Transform(({ value }) => normalizeLoginIdentifier(value))
  @IsLoginIdentifier()
  identifier: string;

  @ApiProperty({ example: 'SecurePassword123!', description: 'Account password' })
  @IsNotEmpty({ message: 'Password is required' })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  password: string;

  @ApiPropertyOptional({
    enum: ['mobile', 'doctor', 'org', 'admin'],
    example: 'mobile',
    description: 'Explicit portal intent evaluated server-side before issuing a full session',
  })
  @IsOptional()
  @IsIn(['mobile', 'doctor', 'org', 'admin'], {
    message: 'portal must be one of: mobile, doctor, org, admin',
  })
  portal?: 'mobile' | 'doctor' | 'org' | 'admin';

  @ApiPropertyOptional({
    example: 'fcm_device_token_abc',
    description: 'FCM push notification token',
  })
  @IsOptional()
  @IsString()
  deviceToken?: string;

  @ApiPropertyOptional({ enum: ['android', 'ios', 'web'], example: 'android' })
  @IsOptional()
  @IsEnum(['android', 'ios', 'web'], { message: 'platform must be android, ios, or web' })
  platform?: 'android' | 'ios' | 'web';
}
