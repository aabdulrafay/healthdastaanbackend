import { Module } from '@nestjs/common';
import { ConsentController } from './consent.controller';
import { AccessLogController } from './access-log.controller';
import { ConsentService } from './consent.service';
import { ConsentRepository } from './consent.repository';
import { ConsentExpirationTask } from './consent-expiration.task';
import { DatabaseModule } from 'src/database/database.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { AuthModule } from '../auth/auth.module';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';

@Module({
  imports: [DatabaseModule, FeatureFlagsModule, AuthModule],
  controllers: [ConsentController, AccessLogController],
  providers: [ConsentService, ConsentRepository, ConsentExpirationTask, ProfileCompletionGuard],
  exports: [ConsentService, ConsentRepository, ConsentExpirationTask],
})
export class ConsentModule {}
