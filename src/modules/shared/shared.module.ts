import { Module } from '@nestjs/common';
import { SharedController } from './shared.controller';
import { SharedService } from './shared.service';
import { ConsentModule } from '../consent/consent.module';
import { PhrModule } from '../phr/phr.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [ConsentModule, PhrModule, AuditModule],
  controllers: [SharedController],
  providers: [SharedService],
  exports: [SharedService],
})
export class SharedModule {}
