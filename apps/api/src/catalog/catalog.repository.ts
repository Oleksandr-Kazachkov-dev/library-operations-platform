import { Injectable } from '@nestjs/common';
import { Book } from '@prisma/client';
import { Database } from '../database/database.service';

@Injectable()
export class CatalogRepository {
  constructor(private readonly db: Database) {}

  findPage(term: string | undefined, offset: number, limit: number) {
    // This expression matches the GIN index in the initial SQL migration.
    return term
      ? this.db.$queryRaw<Book[]>`
        SELECT * FROM "Book"
        WHERE to_tsvector('simple', "title" || ' ' || "author") @@ websearch_to_tsquery('simple', ${term})
        ORDER BY "title", "id" OFFSET ${offset} LIMIT ${limit}
      `
      : this.db.book.findMany({ orderBy: [{ title: 'asc' }, { id: 'asc' }], skip: offset, take: limit });
  }
}
