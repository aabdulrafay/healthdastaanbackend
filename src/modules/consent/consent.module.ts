import { Module } from '@nestjs/common';
import { ConsentController } from './consent.controller';
import { AccessLogController } from './access-log.controller';
import { ConsentService } from './consent.service';
import { ConsentRepository } from './consent.repository';
import { ConsentExpirationTask } from './consent-expiration.task';
import { DatabaseModule } from 'src/database/database.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';

@Module({
  imports: [DatabaseModule, FeatureFlagsModule],
  controllers: [ConsentController, AccessLogController],
  providers: [ConsentService, ConsentRepository, ConsentExpirationTask],
  exports: [ConsentService, ConsentRepository, ConsentExpirationTask],
})
export class ConsentModule {}
