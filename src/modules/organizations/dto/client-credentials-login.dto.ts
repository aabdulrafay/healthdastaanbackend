import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class ClientCredentialsLoginDto {
  @ApiProperty({
    example: 'hd_live_9a7b8c1d2e3f4a5b',
    description: 'Unique client ID provided upon API client creation',
  })
  @IsNotEmpty({ message: 'clientId is required' })
  @IsString({ message: 'clientId must be a string' })
  clientId: string;

  @ApiProperty({
    example: 'hd_sec_4f9a12bc890e71d3...',
    description: 'Secret key provided upon API client creation',
  })
  @IsNotEmpty({ message: 'clientSecret is required' })
  @IsString({ message: 'clientSecret must be a string' })
  clientSecret: string;
}

