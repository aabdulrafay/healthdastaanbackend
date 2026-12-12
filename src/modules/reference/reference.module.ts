import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ReferenceAdminController } from './reference-admin.controller';
import { ReferenceController } from './reference.controller';
import { ReferenceService } from './reference.service';

@Module({
  imports: [AuditModule],
  controllers: [ReferenceController, ReferenceAdminController],
  providers: [ReferenceService],
  exports: [ReferenceService],
})
export class ReferenceModule {}
