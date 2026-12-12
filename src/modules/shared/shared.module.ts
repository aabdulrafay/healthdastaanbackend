import { Module } from '@nestjs/common';
import { SharedController } from './shared.controller';
import { SharedService } from './shared.service';
import { ConsentModule } from '../consent/consent.module';
import { PhrModule } from '../phr/phr.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { ProfileCompletionGuard } from 'src/common/guards/profile-completion.guard';

@Module({
  imports: [ConsentModule, PhrModule, AuditModule, AuthModule],
  controllers: [SharedController],
  providers: [SharedService, ProfileCompletionGuard],
  exports: [SharedService],
})
export class SharedModule {}
