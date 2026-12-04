import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({ example: 'ok', enum: ['ok', 'error'] })
  status: 'ok' | 'error';

  @ApiProperty({ example: '1.0.0' })
  version: string;

  @ApiProperty({ example: '2026-10-24T17:15:00.000Z' })
  time: string;

  @ApiProperty({ example: 'ok', enum: ['ok', 'down'] })
  db: 'ok' | 'down';

  @ApiProperty({ example: 'ok', enum: ['ok', 'down', 'unconfigured'] })
  ai: 'ok' | 'down' | 'unconfigured';
}

export class ReadinessResponseDto {
  @ApiProperty({ example: 'ready', enum: ['ready', 'not_ready'] })
  status: 'ready' | 'not_ready';

  @ApiProperty({ example: '1.0.0' })
  version: string;

  @ApiProperty({ example: '2026-10-24T17:15:00.000Z' })
  time: string;

  @ApiProperty({ example: 'ok', enum: ['ok', 'down'] })
  db: 'ok' | 'down';

  @ApiProperty({ example: 'ok', enum: ['ok', 'down'] })
  hapi: 'ok' | 'down';
}
