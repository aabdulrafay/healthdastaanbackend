import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FeatureFlagCatalogueEntry } from '../auth/dto/feature-flag-catalogue.dto';
import { FeatureFlagsService } from './feature-flags.service';

@ApiTags('Features')
@Controller('features')
export class FeatureFlagsController {
  constructor(private readonly flags: FeatureFlagsService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'Get public feature availability' })
  @ApiResponse({ status: 200, type: [FeatureFlagCatalogueEntry] })
  getFeatures(): Promise<FeatureFlagCatalogueEntry[]> {
    return this.flags.getPublicCatalogue();
  }
}
