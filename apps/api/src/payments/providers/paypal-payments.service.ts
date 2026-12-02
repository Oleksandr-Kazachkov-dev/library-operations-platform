import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PaymentKind, PaymentStatus } from '@prisma/client';
import { Checkout, PaymentUpdate, supportAmount, supportCurrency } from '../payment.types';

const api = 'https://api-m.sandbox.paypal.com';
type PayPalResource = {
  id?: string;
  status?: string;
  custom_id?: string;
  purchase_units?: { payments?: { captures?: { status: string }[] } }[];
  links?: { rel: string; href: string }[];
  supplementary_data?: { related_ids?: { order_id?: string } };
};
type PayPalEvent = { id?: string; event_type?: string; create_time?: string; resource?: PayPalResource };
const subscriptionEvents: Record<string, PaymentStatus> = {
  'BILLING.SUBSCRIPTION.ACTIVATED': 'ACTIVE',
  'BILLING.SUBSCRIPTION.RE-ACTIVATED': 'ACTIVE',
  'BILLING.SUBSCRIPTION.SUSPENDED': 'SUSPENDED',
  'BILLING.SUBSCRIPTION.CANCELLED': 'CANCELED',
  'BILLING.SUBSCRIPTION.EXPIRED': 'EXPIRED',
};

@Injectable()
export class PayPalPaymentsService {
  private readonly clientId = process.env.PAYPAL_CLIENT_ID;
  private readonly clientSecret = process.env.PAYPAL_CLIENT_SECRET;
  private readonly webhookId = process.env.PAYPAL_WEBHOOK_ID;
  private readonly monthlyPlan = process.env.PAYPAL_MONTHLY_PLAN_ID;
  private access?: { token: string; expiresAt: number };

  available(kind: PaymentKind) {
    return Boolean(this.clientId && this.clientSecret && this.webhookId && (kind === 'ONE_TIME' || this.monthlyPlan));
  }

  async checkout(id: string, kind: PaymentKind, returnUrl: string): Promise<Checkout> {
    if (!this.available(kind)) throw new ServiceUnavailableException('PayPal Sandbox checkout is not configured.');
    const recurring = kind === 'SUBSCRIPTION';
    const redirect = { return_url: returnUrl, cancel_url: returnUrl + '&canceled=1' };
    const result = await this.request<PayPalResource>(recurring ? '/v1/billing/subscriptions' : '/v2/checkout/orders', {
      method: 'POST', headers: { 'PayPal-Request-Id': id },
      body: JSON.stringify(recurring ? {
        plan_id: this.monthlyPlan, custom_id: id, application_context: redirect,
      } : {
        intent: 'CAPTURE',
        purchase_units: [{ custom_id: id, amount: { currency_code: supportCurrency, value: (supportAmount / 100).toFixed(2) } }],
        payment_source: { paypal: { experience_context: { ...redirect, shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' } } },
      }),
    });
    const url = result.links?.find((link) => ['approve', 'payer-action'].includes(link.rel))?.href;
    if (!result.id || !url) throw new BadGatewayException('PayPal did not return an approval link.');
    return { externalId: result.id, url, subscriptionId: recurring ? result.id : undefined };
  }

  async capture(id: string, paymentId: string) {
    const path = '/v2/checkout/orders/' + encodeURIComponent(id);
    const order = await this.request<PayPalResource>(path);
    if (order.status === 'COMPLETED') return this.hasCompletedCapture(order);
    if (order.status !== 'APPROVED') throw new BadRequestException('Approve the PayPal order before capturing it.');
    const result = await this.request<PayPalResource>(path + '/capture', {
      method: 'POST', headers: { 'PayPal-Request-Id': paymentId + '-capture' }, body: '{}',
    });
    return this.hasCompletedCapture(result);
  }

  private hasCompletedCapture(order: PayPalResource) {
    return order.purchase_units?.some((unit) => unit.payments?.captures?.some((capture) => capture.status === 'COMPLETED')) ?? false;
  }

  async cancel(id: string) {
    const path = '/v1/billing/subscriptions/' + encodeURIComponent(id);
    const current = await this.request<PayPalResource>(path);
    if (current.status !== 'CANCELLED') {
      await this.request(path + '/cancel', { method: 'POST', body: JSON.stringify({ reason: 'Canceled by the subscriber' }) });
    }
  }

  async decode(event: PayPalEvent, headers: Record<string, unknown>): Promise<PaymentUpdate | undefined> {
    if (!this.available('ONE_TIME')) throw new ServiceUnavailableException('PayPal webhooks are not configured.');
    if (!event?.id || !event.event_type || !event.create_time) throw new BadRequestException('Invalid PayPal event.');
    const signatureFields = ['auth-algo', 'cert-url', 'transmission-id', 'transmission-sig', 'transmission-time'];
    const signature = Object.fromEntries(signatureFields.map((key) => [key.replaceAll('-', '_'), headers['paypal-' + key]]));
    if (Object.values(signature).some((value) => typeof value !== 'string' || !value)) {
      throw new BadRequestException('PayPal signature headers are required.');
    }
    const verification = await this.request<{ verification_status: string }>('/v1/notifications/verify-webhook-signature', {
      method: 'POST', body: JSON.stringify({ ...signature, webhook_id: this.webhookId, webhook_event: event }),
    });
    if (verification.verification_status !== 'SUCCESS') throw new BadRequestException('Invalid PayPal webhook signature.');

    const resource = event.resource;
    const at = new Date(event.create_time);
    if (!resource || Number.isNaN(at.getTime())) return;
    const base = { eventId: event.id, type: event.event_type, at };
    const status = subscriptionEvents[event.event_type];
    if (status && resource.id) {
      return { ...base, status, kind: 'SUBSCRIPTION', localId: resource.custom_id, subscriptionId: resource.id };
    }
    const orderId = resource.supplementary_data?.related_ids?.order_id;
    if (event.event_type === 'PAYMENT.CAPTURE.COMPLETED' && orderId) {
      return { ...base, status: 'PAID', kind: 'ONE_TIME', externalId: orderId };
    }
  }

  private async token() {
    if (!this.clientId || !this.clientSecret) throw new ServiceUnavailableException('PayPal Sandbox is not configured.');
    if (this.access && this.access.expiresAt > Date.now()) return this.access.token;
    const response = await fetch(api + '/v1/oauth2/token', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: 'Basic ' + Buffer.from(this.clientId + ':' + this.clientSecret).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!response.ok) throw new BadGatewayException('PayPal authentication failed.');
    const result = await response.json() as { access_token: string; expires_in: number };
    this.access = { token: result.access_token, expiresAt: Date.now() + Math.max(0, result.expires_in - 30) * 1000 };
    return this.access.token;
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(options.headers);
    headers.set('Authorization', 'Bearer ' + await this.token());
    headers.set('Content-Type', 'application/json');
    const response = await fetch(api + path, { ...options, headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new BadGatewayException('PayPal Sandbox request failed.');
    return response.status === 204 ? undefined as T : response.json() as Promise<T>;
  }
}
