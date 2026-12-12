import { ApiProperty } from '@nestjs/swagger';

export class FeatureFlagCatalogueEntry {
  @ApiProperty()
  key: string;

  @ApiProperty()
  enabled: boolean;

  @ApiProperty({ type: String, nullable: true })
  message: string | null;
}
