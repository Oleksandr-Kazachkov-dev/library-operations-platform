import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountGuard, AccountRequest } from '../accounts/account.guard';
import { ReservationsService } from './reservations.service';

@ApiTags('Catalog')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('api')
export class ReservationsController {
  constructor(private readonly service: ReservationsService) {}

  @Post('books/:id/reservations')
  reserve(@Req() req: AccountRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.reserve(req.accountId, id);
  }

  @Get('reservations')
  mine(@Req() req: AccountRequest) {
    return this.service.mine(req.accountId);
  }

  @Post('reservations/:id/return')
  @HttpCode(200)
  returnBook(@Req() req: AccountRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.returnBook(req.accountId, id);
  }
}
