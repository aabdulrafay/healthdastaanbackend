import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ForgotPasswordDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Registered email or phone number (+923XXXXXXXXX)',
  })
  @IsNotEmpty()
  @IsString()
  identifier: string;
}
