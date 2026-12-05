import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RefreshTokenDto {
  @ApiProperty({
    example: 'd9b2d63d-a233-4123-8478-f99a987d6e42',
    description: 'The refresh token string received during login/refresh',
  })
  @IsNotEmpty({ message: 'refreshToken is required' })
  @IsString()
  refreshToken: string;
}
