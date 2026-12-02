import { Controller, Get, Injectable, Logger, BeforeApplicationShutdown, OnModuleInit, Req, Sse, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { exhaustMap, map, takeUntil, timer } from 'rxjs';
import { AccountGuard } from './accounts';
import { Database } from './database';
import { liveInventoryChannel } from './inventory.gateway';

const queueName = process.env.LIBRARY_QUEUE_NAME ?? 'library-notifications';

@Injectable()
export class Notifications implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(Notifications.name);
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', { maxRetriesPerRequest: null });
  private readonly queue = new Queue(queueName, { connection: this.redis });
  private worker?: Worker<{ eventId: string }>;
  private interval?: NodeJS.Timeout;
  private running?: Promise<void>;
  private closing = false;

  constructor(private readonly db: Database) {}

  onModuleInit() {
    this.redis.on('error', (error) => this.logger.warn(error.message));
    this.queue.on('error', (error) => this.logger.warn(error.message));
    this.worker = new Worker<{ eventId: string }>(queueName, async ({ data }) => {
      await this.db.outboxEvent.updateMany({
        where: { id: data.eventId, deliveredAt: null },
        data: { deliveredAt: new Date() },
      });
      await this.redis.publish(liveInventoryChannel(), data.eventId);
    }, { connection: this.redis, concurrency: 4 });
    this.worker.on('error', (error) => this.logger.warn(error.message));
    this.interval = setInterval(() => {
      if (this.running || this.closing || this.redis.status !== 'ready') return;
      this.running = this.dispatch().catch((error: Error) => this.logger.warn(error.message)).finally(() => {
        this.running = undefined;
      });
    }, 750);
  }

  recent(accountId: string) {
    return this.db.outboxEvent.findMany({
      where: { accountId, deliveredAt: { not: null } },
      orderBy: [{ deliveredAt: 'desc' }, { id: 'desc' }],
      select: { id: true, type: true, bookTitle: true, deliveredAt: true },
      take: 20,
    });
  }

  private async dispatch() {
    const events = await this.db.outboxEvent.findMany({
      where: { deliveredAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
      take: 30,
    });
    if (!events.length) return;
    if (this.closing || this.redis.status !== 'ready') return;

    await this.queue.addBulk(events.map(({ id }) => ({
      name: 'deliver',
      data: { eventId: id },
      opts: {
        jobId: id,
        attempts: 4,
        backoff: { type: 'exponential', delay: 500 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    })));
  }

  async beforeApplicationShutdown() {
    this.closing = true;
    clearInterval(this.interval);
    await this.worker?.close();
    await this.queue.close();
    this.redis.disconnect();
    await this.running;
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('api/notifications')
export class NotificationsController {
  constructor(private readonly notifications: Notifications) {}

  @Get()
  recent(@Req() req: { accountId: string }) {
    return this.notifications.recent(req.accountId);
  }

  @Sse('stream')
  stream(@Req() req: { accountId: string; sessionExpiresAt: number }) {
    return timer(0, 1500).pipe(
      exhaustMap(() => this.notifications.recent(req.accountId)),
      map((data) => ({ data, type: 'notifications' })),
      takeUntil(timer(Math.max(0, req.sessionExpiresAt - Date.now()))),
    );
  }
}
