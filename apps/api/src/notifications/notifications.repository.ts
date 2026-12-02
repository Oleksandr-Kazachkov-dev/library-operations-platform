import { Injectable } from '@nestjs/common';
import { Database } from '../database/database.service';

@Injectable()
export class NotificationsRepository {
  constructor(private readonly db: Database) {}

  markDelivered(id: string) {
    return this.db.outboxEvent.updateMany({
      where: { id, deliveredAt: null }, data: { deliveredAt: new Date() },
    });
  }

  pending() {
    return this.db.outboxEvent.findMany({
      where: { deliveredAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true }, take: 30,
    });
  }

  recent(accountId: string) {
    return this.db.outboxEvent.findMany({
      where: { accountId, deliveredAt: { not: null } },
      orderBy: [{ deliveredAt: 'desc' }, { id: 'desc' }],
      select: { id: true, type: true, bookTitle: true, deliveredAt: true },
      take: 20,
    });
  }
}
