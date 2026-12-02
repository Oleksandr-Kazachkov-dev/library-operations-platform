import { BeforeApplicationShutdown, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { KnowledgeConfig } from './knowledge.config';
import { KnowledgeRepository } from './knowledge.repository';
import { DocumentFormat } from './knowledge.types';
import { keywords, splitDocument } from './retrieval';
import { extractText } from './providers/document-parser';
import { KnowledgeGraph } from './providers/knowledge-graph.service';
import { KnowledgeModel } from './providers/knowledge-model.service';
import { KnowledgeStorage } from './providers/knowledge-storage.service';
import { KnowledgeVectors } from './providers/knowledge-vectors.service';

type Job = { id: string };
const attempts = 3;

@Injectable()
export class KnowledgeIngestionWorker implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(KnowledgeIngestionWorker.name);
  private redis?: Redis;
  private queue?: Queue<Job>;
  private worker?: Worker<Job>;
  private timer?: NodeJS.Timeout;
  private dispatching?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly config: KnowledgeConfig,
    private readonly repository: KnowledgeRepository,
    private readonly storage: KnowledgeStorage,
    private readonly model: KnowledgeModel,
    private readonly vectors: KnowledgeVectors,
    private readonly graph: KnowledgeGraph,
  ) {}

  onModuleInit() {
    if (!this.config.enabled) return;
    const connection = new Redis(this.config.redisUrl, { maxRetriesPerRequest: null });
    this.redis = connection;
    const warn = () => this.logger.warn({ event: 'knowledge.queue_error' });
    connection.on('error', warn);
    const queue = new Queue<Job>(this.config.queue, { connection });
    const worker = new Worker<Job>(this.config.queue, async (job) => {
      try {
        await this.index(job.data.id);
      } catch {
        if (job.attemptsMade + 1 >= attempts) {
          await this.repository.complete(job.data.id, 'FAILED');
          this.logger.warn({ event: 'knowledge.ingestion_failed', documentId: job.data.id });
          return;
        }
        throw new Error('Document ingestion failed and will be retried.');
      }
    }, { connection, concurrency: 2 });
    queue.on('error', warn);
    worker.on('error', warn);
    this.queue = queue;
    this.worker = worker;
    this.timer = setInterval(() => {
      if (this.stopping || this.dispatching || connection.status !== 'ready') return;
      this.dispatching = this.dispatch(queue).catch(warn).finally(() => { this.dispatching = undefined; });
    }, 1000);
  }

  private async dispatch(queue: Queue<Job>) {
    const records = await this.repository.pending();
    if (this.stopping || this.redis?.status !== 'ready' || !records.length) return;
    await queue.addBulk(records.map(({ id }) => ({
      name: 'index', data: { id },
      opts: { jobId: id, attempts, backoff: { type: 'exponential', delay: 1500 }, removeOnComplete: true, removeOnFail: true },
    })));
  }

  private async index(id: string) {
    const record = await this.repository.findPending(id);
    if (!record) return;
    const text = (await extractText(record.format as DocumentFormat, await this.storage.read(record.objectKey))).trim().slice(0, 60000);
    const pieces = splitDocument(text);
    if (!pieces.length) {
      await this.repository.complete(id, 'FAILED');
      return;
    }
    const chunks = await this.repository.chunks(id, pieces);
    for (let offset = 0; offset < chunks.length; offset += 12) {
      const batch = chunks.slice(offset, offset + 12);
      const embeddings = await this.model.embed(batch.map((chunk) => chunk.text));
      if (embeddings.length !== batch.length || embeddings.some((vector) => !vector.length)) throw new Error('Missing document vectors.');
      await this.vectors.index(record.accountId, batch.map((chunk, index) => ({ id: chunk.id, vector: embeddings[index] })));
    }
    await this.graph.index(record.accountId, id, record.name, keywords(text));
    await this.repository.complete(id, 'READY');
  }

  async beforeApplicationShutdown() {
    this.stopping = true;
    clearInterval(this.timer);
    await this.worker?.close();
    await this.queue?.close();
    this.redis?.disconnect();
    await this.dispatching;
  }
}
