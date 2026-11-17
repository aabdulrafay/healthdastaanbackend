import { Module } from '@nestjs/common';
import { DatabaseModule } from 'src/database/database.module';
import { AuditModule } from '../audit/audit.module';
import { IdentityRepository } from './identity.repository';
import { IdentityService } from './identity.service';
import { IdentityController } from './identity.controller';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [IdentityController],
  providers: [IdentityRepository, IdentityService],
  exports: [IdentityService, IdentityRepository],
})
export class IdentityModule {}
