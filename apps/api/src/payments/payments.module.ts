import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { DatabaseModule } from '../database/database.module';
import { PaymentsController } from './payments.controller';
import { PaymentsRepository } from './payments.repository';
import { PaymentsService } from './payments.service';
import { PayPalPaymentsService } from './providers/paypal-payments.service';
import { StripePaymentsService } from './providers/stripe-payments.service';

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [PaymentsController],
  providers: [PaymentsRepository, PaymentsService, StripePaymentsService, PayPalPaymentsService],
})
export class PaymentsModule {}
