import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountGuard, AccountRequest } from '../accounts/account.guard';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@Controller('api/payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get('options')
  options() {
    return this.service.options();
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  list(@Req() req: AccountRequest) {
    return this.service.list(req.accountId);
  }

  @Post('checkout')
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  checkout(@Req() req: AccountRequest, @Body() dto: CreateCheckoutDto) {
    return this.service.checkout(req.accountId, dto);
  }

  @Post(':id/capture')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  capture(@Req() req: AccountRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.capture(req.accountId, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  cancel(@Req() req: AccountRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(req.accountId, id);
  }

  @Post('webhooks/stripe')
  @HttpCode(200)
  stripeWebhook(@Req() req: { rawBody?: Buffer }, @Headers('stripe-signature') signature?: string) {
    return this.service.stripeWebhook(req.rawBody, signature);
  }

  @Post('webhooks/paypal')
  @HttpCode(200)
  paypalWebhook(@Body() event: Parameters<PaymentsService['paypalWebhook']>[0], @Headers() headers: Record<string, unknown>) {
    return this.service.paypalWebhook(event, headers);
  }
}
