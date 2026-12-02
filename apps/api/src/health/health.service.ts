import { Injectable } from '@nestjs/common';
import { Database } from '../database/database.service';

@Injectable()
export class HealthService {
  constructor(private readonly database: Database) {}

  async check() {
    await this.database.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
}
