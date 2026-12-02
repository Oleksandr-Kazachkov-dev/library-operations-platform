import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../database/database.service';

const publicAccount = { id: true, name: true, email: true } satisfies Prisma.AccountSelect;

@Injectable()
export class AccountsRepository {
  constructor(private readonly db: Database) {}

  create(data: Pick<Prisma.AccountCreateInput, 'name' | 'email' | 'passwordHash'>) {
    return this.db.account.create({ data, select: publicAccount });
  }

  findByEmail(email: string) {
    return this.db.account.findUnique({ where: { email } });
  }
}
