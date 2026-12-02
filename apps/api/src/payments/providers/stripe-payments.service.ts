import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PaymentKind } from '@prisma/client';
import Stripe from 'stripe';
import { Checkout, PaymentUpdate, supportAmount, supportCurrency } from '../payment.types';

@Injectable()
export class StripePaymentsService {
  private readonly secret = process.env.STRIPE_SECRET_KEY;
  private readonly signingSecret = process.env.STRIPE_WEBHOOK_SECRET;
  private readonly monthlyPrice = process.env.STRIPE_MONTHLY_PRICE_ID;
  private readonly sdk = this.secret?.startsWith('sk_test_')
    ? new Stripe(this.secret, { timeout: 8000, maxNetworkRetries: 2 })
    : undefined;

  available(kind: PaymentKind) {
    return Boolean(this.sdk && this.signingSecret && (kind === 'ONE_TIME' || this.monthlyPrice));
  }

  async checkout(id: string, kind: PaymentKind, returnUrl: string): Promise<Checkout> {
    if (!this.sdk || !this.available(kind)) throw new ServiceUnavailableException('Stripe test checkout is not configured.');
    const recurring = kind === 'SUBSCRIPTION';
    const result = await this.sdk.checkout.sessions.create({
      mode: recurring ? 'subscription' : 'payment',
      line_items: recurring
        ? [{ price: this.monthlyPrice!, quantity: 1 }]
        : [{ price_data: { currency: supportCurrency.toLowerCase(), unit_amount: supportAmount, product_data: { name: 'Library support' } }, quantity: 1 }],
      metadata: { paymentId: id },
      subscription_data: recurring ? { metadata: { paymentId: id } } : undefined,
      success_url: returnUrl,
      cancel_url: returnUrl + '&canceled=1',
    }, { idempotencyKey: id });

    if (!result.url) throw new BadGatewayException('Stripe did not return a checkout link.');
    return { externalId: result.id, url: result.url };
  }

  async cancel(id: string) {
    if (!this.sdk) throw new ServiceUnavailableException();
    const subscription = await this.sdk.subscriptions.retrieve(id);
    if (subscription.status !== 'canceled') await this.sdk.subscriptions.cancel(id);
  }

  decode(rawBody: Buffer | undefined, signature: string | undefined): PaymentUpdate | undefined {
    if (!this.sdk || !this.signingSecret) throw new ServiceUnavailableException('Stripe webhooks are not configured.');
    if (!rawBody || !signature) throw new BadRequestException('Stripe signature and raw body are required.');
    let event: Stripe.Event;
    try {
      event = this.sdk.webhooks.constructEvent(rawBody, signature, this.signingSecret);
    } catch {
      throw new BadRequestException('Invalid Stripe webhook signature.');
    }
    if (event.livemode) throw new BadRequestException('Only Stripe test events are accepted.');
    const base = { eventId: event.id, type: event.type, at: new Date(event.created * 1000) };

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired': {
        const session = event.data.object;
        const kind = session.mode === 'subscription' ? 'SUBSCRIPTION' : 'ONE_TIME';
        if (event.type === 'checkout.session.completed' && kind === 'ONE_TIME' && session.payment_status !== 'paid') return;
        // Subscription lifecycle events are authoritative for activation.
        if (kind === 'SUBSCRIPTION' && event.type === 'checkout.session.completed') return;
        const status = event.type === 'checkout.session.expired' ? 'EXPIRED'
          : event.type === 'checkout.session.async_payment_failed' ? 'FAILED'
          : kind === 'SUBSCRIPTION' ? 'ACTIVE' : 'PAID';
        return { ...base, kind, status, localId: session.metadata?.paymentId, externalId: session.id };
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object;
        const status = event.type === 'customer.subscription.deleted' || subscription.status === 'canceled' ? 'CANCELED'
          : subscription.status === 'active' || subscription.status === 'trialing' ? 'ACTIVE'
          : subscription.status === 'incomplete_expired' ? 'EXPIRED'
          : subscription.status === 'incomplete' ? 'PENDING' : 'SUSPENDED';
        return { ...base, kind: 'SUBSCRIPTION', status, localId: subscription.metadata?.paymentId, subscriptionId: subscription.id };
      }
    }
  }
}
