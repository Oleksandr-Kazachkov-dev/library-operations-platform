import { Injectable } from '@nestjs/common';
import { PaymentProvider, Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { Database } from '../database/database.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { Checkout, PaymentUpdate } from './payment.types';

@Injectable()
export class PaymentsRepository {
  constructor(private readonly db: Database) {}

  list(accountId: string) {
    return this.db.payment.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: { id: true, provider: true, kind: true, status: true, createdAt: true, checkoutUrl: true },
    });
  }

  findOwned(accountId: string, id: string) {
    return this.db.payment.findFirst({ where: { id, accountId } });
  }

  async start(accountId: string, dto: CreateCheckoutDto) {
    const { idempotencyKey, kind, provider } = dto;
    await this.db.payment.createMany({
      data: [{ accountId, idempotencyKey, provider, kind }],
      skipDuplicates: true,
    });
    return this.db.payment.findUniqueOrThrow({
      where: { accountId_idempotencyKey: { accountId, idempotencyKey } },
    });
  }

  attachCheckout(id: string, result: Checkout) {
    return this.db.payment.update({
      where: { id },
      data: { externalId: result.externalId, checkoutUrl: result.url, externalSubscription: result.subscriptionId },
    });
  }

  markPaid(id: string) {
    return this.db.payment.updateMany({ where: { id, status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'PAID' } });
  }

  markCanceled(id: string) {
    return this.db.payment.update({ where: { id }, data: { status: 'CANCELED' } });
  }

  applyEvent(provider: PaymentProvider, event: PaymentUpdate) {
    return this.db.$transaction(async (tx) => {
      const match: Prisma.PaymentWhereInput[] = [];
      if (event.localId && isUUID(event.localId, '4')) match.push({ id: event.localId });
      if (event.externalId) match.push({ externalId: event.externalId });
      if (event.subscriptionId) match.push({ externalSubscription: event.subscriptionId });
      if (!match.length) return 'unmatched';

      const payment = await tx.payment.findFirst({ where: { provider, kind: event.kind, OR: match }, select: { id: true } });
      if (!payment) return 'unmatched';
      const receipt = await tx.paymentEvent.createMany({
        data: [{ provider, externalId: event.eventId, eventType: event.type }],
        skipDuplicates: true,
      });
      if (!receipt.count) return 'duplicate';

      const changed = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: { notIn: ['CANCELED', 'PAID'] },
          OR: [{ lastEventAt: null }, { lastEventAt: { lte: event.at } }],
        },
        data: { status: event.status, lastEventAt: event.at, externalSubscription: event.subscriptionId },
      });
      return changed.count ? 'applied' : 'stale';
    });
  }
}
