import { PaymentKind, PaymentStatus } from '@prisma/client';

export type PaymentUpdate = {
  eventId: string;
  type: string;
  at: Date;
  status: PaymentStatus;
  kind: PaymentKind;
  localId?: string;
  externalId?: string;
  subscriptionId?: string;
};

export type Checkout = { externalId: string; url: string; subscriptionId?: string };
export const supportAmount = 500;
export const supportCurrency = 'USD';
