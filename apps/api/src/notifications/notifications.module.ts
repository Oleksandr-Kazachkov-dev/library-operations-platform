import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { DatabaseModule } from '../database/database.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';
import { NotificationsWorker } from './notifications.worker';

@Module({
  imports: [DatabaseModule, AccountsModule],
  controllers: [NotificationsController],
  providers: [NotificationsRepository, NotificationsService, NotificationsWorker],
})
export class NotificationsModule {}
