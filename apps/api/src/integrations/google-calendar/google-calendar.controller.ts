import { Controller, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountGuard, AccountRequest } from '../../accounts/account.guard';
import { GoogleCalendarService } from './google-calendar.service';

@ApiTags('Integrations')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('api/integrations/google-calendar')
export class GoogleCalendarController {
  constructor(private readonly service: GoogleCalendarService) {}

  @Put('reservations/:id')
  addReminder(@Req() req: AccountRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.addReminder(req.accountId, id);
  }
}
