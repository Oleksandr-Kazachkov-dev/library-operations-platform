import { Controller, Get, Req, Sse, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountGuard, AccountRequest } from '../accounts/account.guard';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('api/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  recent(@Req() req: AccountRequest) {
    return this.notifications.recent(req.accountId);
  }

  @Sse('stream')
  stream(@Req() req: AccountRequest) {
    return this.notifications.stream(req.accountId, req.sessionExpiresAt);
  }
}
