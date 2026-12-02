import { ConflictException, Injectable } from '@nestjs/common';
import { Database } from '../database/database.service';
import { DocumentFormat } from './knowledge.types';

@Injectable()
export class KnowledgeRepository {
  constructor(private readonly db: Database) {}

  list(accountId: string) {
    return this.db.knowledgeDocument.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, status: true, createdAt: true },
      take: 24,
    });
  }

  create(id: string, accountId: string, name: string, objectKey: string, format: DocumentFormat) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${accountId}::uuid FOR UPDATE`;
      const count = await tx.knowledgeDocument.count({ where: { accountId } });
      if (count >= 24) throw new ConflictException('This demo allows up to 24 knowledge documents per account.');
      return tx.knowledgeDocument.create({
        data: { id, accountId, name, objectKey, format },
        select: { id: true, name: true, status: true, createdAt: true },
      });
    });
  }

  pending() {
    return this.db.knowledgeDocument.findMany({
      where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' }, select: { id: true }, take: 25,
    });
  }

  findPending(id: string) {
    return this.db.knowledgeDocument.findFirst({ where: { id, status: 'PENDING' } });
  }

  async chunks(id: string, data: { ordinal: number; text: string; parentText: string }[]) {
    await this.db.knowledgeChunk.createMany({
      data: data.map((chunk) => ({ documentId: id, ...chunk })), skipDuplicates: true,
    });
    return this.db.knowledgeChunk.findMany({ where: { documentId: id }, orderBy: { ordinal: 'asc' } });
  }

  complete(id: string, status: 'READY' | 'FAILED') {
    return this.db.knowledgeDocument.updateMany({ where: { id, status: 'PENDING' }, data: { status } });
  }

  lexical(accountId: string) {
    return this.db.knowledgeChunk.findMany({
      where: { document: { accountId, status: 'READY' } }, select: { id: true, text: true },
    });
  }

  async sources(accountId: string, ids: string[]) {
    const rows = await this.db.knowledgeChunk.findMany({
      where: { id: { in: ids }, document: { accountId, status: 'READY' } },
      include: { document: { select: { name: true } } },
    });
    return rows.map(({ document, ...row }) => ({ ...row, name: document.name }));
  }
}
