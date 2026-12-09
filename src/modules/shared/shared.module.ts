import { Module } from '@nestjs/common';
import { SharedController } from './shared.controller';
import { SharedService } from './shared.service';
import { ConsentModule } from '../consent/consent.module';
import { PhrModule } from '../phr/phr.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';
import { PractitionerCapabilityGuard } from 'src/common/guards/practitioner-capability.guard';

@Module({
  imports: [ConsentModule, PhrModule, AuditModule, AuthModule],
  controllers: [SharedController],
  providers: [SharedService, ProfileCompletionGuard, PractitionerCapabilityGuard],
  exports: [SharedService],
})
export class SharedModule {}
