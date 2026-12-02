import { ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Book, Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AccountGuard } from './accounts';
import { Database } from './database';

class CatalogQuery {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 1000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page = 1;
}

@Injectable()
export class Catalog {
  constructor(private readonly db: Database) {}

  async search(query: CatalogQuery) {
    const pageSize = 12;
    const offset = (query.page - 1) * pageSize;
    const term = query.q?.trim();
    // This expression matches the GIN index in the initial SQL migration.
    const rows = term
      ? await this.db.$queryRaw<Book[]>`
        SELECT * FROM "Book"
        WHERE to_tsvector('simple', "title" || ' ' || "author") @@ websearch_to_tsquery('simple', ${term})
        ORDER BY "title", "id" OFFSET ${offset} LIMIT ${pageSize + 1}
      `
      : await this.db.book.findMany({ orderBy: [{ title: 'asc' }, { id: 'asc' }], skip: offset, take: pageSize + 1 });
    return { books: rows.slice(0, pageSize), page: query.page, hasMore: rows.length > pageSize };
  }

  async reserve(accountId: string, bookId: string) {
    try {
      return await this.db.$transaction(async (tx) => {
        const updated = await tx.book.updateMany({
          where: { id: bookId, availableCopies: { gt: 0 } },
          data: { availableCopies: { decrement: 1 } },
        });
        const book = await tx.book.findUnique({ where: { id: bookId } });
        if (!book) throw new NotFoundException('Book not found.');
        if (!updated.count) throw new ConflictException('No copies are available.');
        const reservation = await tx.reservation.create({ data: { accountId, bookId }, include: { book: true } });
        await tx.outboxEvent.create({ data: { accountId, type: 'BOOK_RESERVED', bookTitle: book.title } });
        return reservation;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You already have an active reservation for this book.');
      }
      throw error;
    }
  }

  async returnBook(accountId: string, reservationId: string) {
    return this.db.$transaction(async (tx) => {
      const reservation = await tx.reservation.findFirst({ where: { id: reservationId, accountId } });
      if (!reservation) throw new NotFoundException('Reservation not found.');
      await tx.$queryRaw`SELECT "id" FROM "Book" WHERE "id" = ${reservation.bookId}::uuid FOR UPDATE`;
      const closed = await tx.reservation.updateMany({
        where: { id: reservationId, status: 'ACTIVE' },
        data: { status: 'RETURNED', closedAt: new Date() },
      });
      if (!closed.count) throw new ConflictException('The book has already been returned.');
      const book = await tx.book.update({
        where: { id: reservation.bookId },
        data: { availableCopies: { increment: 1 } },
      });
      await tx.outboxEvent.create({ data: { accountId, type: 'BOOK_RETURNED', bookTitle: book.title } });
      return { id: reservationId, status: 'RETURNED' };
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
}

type AccountRequest = { accountId: string };

@ApiTags('Catalog')
@Controller('api')
export class CatalogController {
  constructor(private readonly catalog: Catalog) {}

  @Get('books')
  search(@Query() query: CatalogQuery) {
    return this.catalog.search(query);
  }

  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Post('books/:id/reservations')
  reserve(@Req() req: AccountRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.reserve(req.accountId, id);
  }

  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Get('reservations')
  mine(@Req() req: AccountRequest) {
    return this.catalog.mine(req.accountId);
  }

  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Post('reservations/:id/return')
  @HttpCode(200)
  returnBook(@Req() req: AccountRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.returnBook(req.accountId, id);
  }
}
