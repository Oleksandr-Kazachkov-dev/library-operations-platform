import { BadGatewayException, ConflictException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PaymentProvider } from '@prisma/client';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { PaymentUpdate } from './payment.types';
import { PaymentsRepository } from './payments.repository';
import { PayPalPaymentsService } from './providers/paypal-payments.service';
import { StripePaymentsService } from './providers/stripe-payments.service';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';

  constructor(
    private readonly repository: PaymentsRepository,
    private readonly stripe: StripePaymentsService,
    private readonly paypal: PayPalPaymentsService,
  ) {}

  options() {
    return {
      stripe: { oneTime: this.stripe.available('ONE_TIME'), subscription: this.stripe.available('SUBSCRIPTION') },
      paypal: { oneTime: this.paypal.available('ONE_TIME'), subscription: this.paypal.available('SUBSCRIPTION') },
    };
  }

  list(accountId: string) {
    return this.repository.list(accountId);
  }

  async checkout(accountId: string, dto: CreateCheckoutDto) {
    const provider = this.provider(dto.provider);
    if (!provider.available(dto.kind)) throw new ServiceUnavailableException('This sandbox payment option is not configured.');
    const payment = await this.repository.start(accountId, dto);
    if (payment.kind !== dto.kind || payment.provider !== dto.provider) {
      throw new ConflictException('This idempotency key already belongs to a different checkout.');
    }
    if (payment.status !== 'PENDING') return { id: payment.id, status: payment.status };
    if (payment.checkoutUrl) return { id: payment.id, status: payment.status, url: payment.checkoutUrl };

    const redirect = new URL('/', this.webOrigin);
    redirect.searchParams.set('payment', payment.id);
    const result = await this.runProvider(dto.provider, 'checkout', () => provider.checkout(payment.id, payment.kind, redirect.href));
    const updated = await this.repository.attachCheckout(payment.id, result);
    return { id: updated.id, status: updated.status, url: updated.status === 'PENDING' ? result.url : undefined };
  }

  async capture(accountId: string, id: string) {
    const payment = await this.owned(accountId, id);
    if (payment.provider !== 'PAYPAL' || payment.kind !== 'ONE_TIME' || !payment.externalId) {
      throw new ConflictException('This is not a PayPal one-time order.');
    }
    if (payment.status === 'PAID') return { id, status: 'PAID' };
    if (!['PENDING', 'FAILED'].includes(payment.status)) throw new ConflictException('This order cannot be captured.');
    const orderId = payment.externalId;
    const captured = await this.runProvider('PAYPAL', 'capture', () => this.paypal.capture(orderId, id));
    if (captured) await this.repository.markPaid(id);
    return { id, status: captured ? 'PAID' : 'PENDING' };
  }

  async cancel(accountId: string, id: string) {
    const payment = await this.owned(accountId, id);
    if (payment.kind !== 'SUBSCRIPTION') throw new ConflictException('This payment is not a subscription.');
    if (payment.status === 'CANCELED') return { id, status: 'CANCELED' };
    if (!payment.externalSubscription || !['ACTIVE', 'SUSPENDED'].includes(payment.status)) {
      throw new ConflictException('This subscription is not ready to cancel.');
    }
    const subscriptionId = payment.externalSubscription;
    await this.runProvider(payment.provider, 'cancel', () => this.provider(payment.provider).cancel(subscriptionId));
    await this.repository.markCanceled(id);
    return { id, status: 'CANCELED' };
  }

  async stripeWebhook(body: Buffer | undefined, signature: string | undefined) {
    return this.record('STRIPE', this.stripe.decode(body, signature));
  }

  async paypalWebhook(...input: Parameters<PayPalPaymentsService['decode']>) {
    const update = await this.runProvider('PAYPAL', 'verify-webhook', () => this.paypal.decode(...input));
    return this.record('PAYPAL', update);
  }

  private async record(provider: PaymentProvider, event?: PaymentUpdate) {
    if (!event) return { received: true };
    const outcome = await this.repository.applyEvent(provider, event);
    this.logger.log({ event: 'payment.webhook', provider, type: event.type, outcome });
    return { received: true };
  }

  private async owned(accountId: string, id: string) {
    const payment = await this.repository.findOwned(accountId, id);
    if (!payment) throw new NotFoundException('Payment not found.');
    return payment;
  }

  private provider(provider: PaymentProvider) {
    return provider === 'STRIPE' ? this.stripe : this.paypal;
  }

  private async runProvider<T>(provider: PaymentProvider, operation: string, execute: () => Promise<T>) {
    try {
      return await execute();
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500) throw error;
      this.logger.warn({ event: 'payment.provider_error', provider, operation });
      throw new BadGatewayException('The payment provider could not complete this request.');
    }
  }
}
