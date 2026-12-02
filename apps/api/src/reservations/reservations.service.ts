import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ReservationsRepository } from './reservations.repository';

@Injectable()
export class ReservationsService {
  constructor(private readonly repository: ReservationsRepository) {}

  async reserve(accountId: string, bookId: string) {
    try {
      const result = await this.repository.reserve(accountId, bookId);
      switch (result.outcome) {
        case 'missing': throw new NotFoundException('Book not found.');
        case 'unavailable': throw new ConflictException('No copies are available.');
        case 'reserved': return result.reservation;
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You already have an active reservation for this book.');
      }
      throw error;
    }
  }

  async returnBook(accountId: string, id: string) {
    const outcome = await this.repository.returnBook(accountId, id);
    if (outcome === 'missing') throw new NotFoundException('Reservation not found.');
    if (outcome === 'already-returned') throw new ConflictException('The book has already been returned.');
    return { id, status: 'RETURNED' };
  }

  mine(accountId: string) {
    return this.repository.mine(accountId);
  }
}
