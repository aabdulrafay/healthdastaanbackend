import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmailOrPakistaniPhone,
  normalizeEmailOrPakistaniPhone,
} from 'src/common/validators';

export class ForgotPasswordDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Registered email or phone number (+923XXXXXXXXX)',
  })
  @IsNotEmpty({ message: 'Email or phone number is required' })
  @IsString()
  @Transform(({ value }) => normalizeEmailOrPakistaniPhone(value))
  @IsEmailOrPakistaniPhone()
  identifier: string;
}
