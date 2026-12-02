import { Injectable } from '@nestjs/common';
import { Database } from '../database/database.service';

@Injectable()
export class ReservationsRepository {
  constructor(private readonly db: Database) {}

  reserve(accountId: string, bookId: string) {
    return this.db.$transaction(async (tx) => {
      const updated = await tx.book.updateMany({
        where: { id: bookId, availableCopies: { gt: 0 } },
        data: { availableCopies: { decrement: 1 } },
      });
      const book = await tx.book.findUnique({ where: { id: bookId } });
      if (!book) return { outcome: 'missing' } as const;
      if (!updated.count) return { outcome: 'unavailable' } as const;
      const reservation = await tx.reservation.create({ data: { accountId, bookId }, include: { book: true } });
      await tx.outboxEvent.create({ data: { accountId, type: 'BOOK_RESERVED', bookTitle: book.title } });
      return { outcome: 'reserved', reservation } as const;
    });
  }

  returnBook(accountId: string, reservationId: string) {
    return this.db.$transaction(async (tx) => {
      const reservation = await tx.reservation.findFirst({ where: { id: reservationId, accountId } });
      if (!reservation) return 'missing';
      // Acquire locks in the same order as reserve to avoid a deadlock on the book row.
      await tx.$queryRaw`SELECT "id" FROM "Book" WHERE "id" = ${reservation.bookId}::uuid FOR UPDATE`;
      const closed = await tx.reservation.updateMany({
        where: { id: reservationId, status: 'ACTIVE' },
        data: { status: 'RETURNED', closedAt: new Date() },
      });
      if (!closed.count) return 'already-returned';
      const book = await tx.book.update({
        where: { id: reservation.bookId },
        data: { availableCopies: { increment: 1 } },
      });
      await tx.outboxEvent.create({ data: { accountId, type: 'BOOK_RETURNED', bookTitle: book.title } });
      return 'returned';
    });
  }

  mine(accountId: string) {
    return this.db.reservation.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      include: { book: true },
      take: 100,
    });
  }

  findReminder(accountId: string, id: string) {
    return this.db.reservation.findFirst({
      where: { accountId, id },
      select: { id: true, createdAt: true, status: true, book: { select: { title: true } } },
    });
  }
}
