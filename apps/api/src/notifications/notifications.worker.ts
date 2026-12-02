import { BeforeApplicationShutdown, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { NotificationsRepository } from './notifications.repository';
import { liveInventoryChannel } from '../inventory/inventory.channel';

const queueName = process.env.LIBRARY_QUEUE_NAME ?? 'library-notifications';

@Injectable()
export class NotificationsWorker implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(NotificationsWorker.name);
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', { maxRetriesPerRequest: null });
  private readonly queue = new Queue(queueName, { connection: this.redis });
  private worker?: Worker<{ eventId: string }>;
  private interval?: NodeJS.Timeout;
  private running?: Promise<void>;
  private closing = false;

  constructor(private readonly repository: NotificationsRepository) {}

  onModuleInit() {
    this.redis.on('error', (error) => this.logger.warn(error.message));
    this.queue.on('error', (error) => this.logger.warn(error.message));
    this.worker = new Worker<{ eventId: string }>(queueName, async ({ data }) => {
      await this.repository.markDelivered(data.eventId);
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

  private async dispatch() {
    const events = await this.repository.pending();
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
