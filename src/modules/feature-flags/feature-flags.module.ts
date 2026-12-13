import { Module, Global } from '@nestjs/common';
import { FeatureFlagsService } from './feature-flags.service';
import { FeatureFlagsGuard } from './feature-flags.guard';
import { FeatureFlagsController } from './feature-flags.controller';
import { DatabaseModule } from 'src/database/database.module';
import { AuditModule } from '../audit/audit.module';

@Global()
@Module({
  imports: [DatabaseModule, AuditModule],
  providers: [FeatureFlagsService, FeatureFlagsGuard],
  controllers: [FeatureFlagsController],
  exports: [FeatureFlagsService, FeatureFlagsGuard],
})
export class FeatureFlagsModule {}
