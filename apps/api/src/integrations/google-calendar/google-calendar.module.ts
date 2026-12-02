import { Module } from '@nestjs/common';
import { AccountsModule } from '../../accounts/accounts.module';
import { ReservationsModule } from '../../reservations/reservations.module';
import { GoogleCalendarController } from './google-calendar.controller';
import { GoogleCalendarService } from './google-calendar.service';

@Module({
  imports: [AccountsModule, ReservationsModule],
  controllers: [GoogleCalendarController],
  providers: [GoogleCalendarService],
  exports: [GoogleCalendarService],
})
export class GoogleCalendarModule {}
