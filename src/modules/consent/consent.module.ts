import { Module } from '@nestjs/common';
import { ConsentController } from './consent.controller';
import { AccessLogController } from './access-log.controller';
import { ConsentService } from './consent.service';
import { ConsentRepository } from './consent.repository';
import { DatabaseModule } from 'src/database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [ConsentController, AccessLogController],
  providers: [ConsentService, ConsentRepository],
  exports: [ConsentService, ConsentRepository],
})
export class ConsentModule {}
