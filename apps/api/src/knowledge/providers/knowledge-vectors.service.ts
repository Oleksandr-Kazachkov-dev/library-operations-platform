import { Injectable } from '@nestjs/common';
import { QdrantClient } from '@qdrant/js-client-rest';
import { KnowledgeConfig } from '../knowledge.config';

@Injectable()
export class KnowledgeVectors {
  private readonly client: QdrantClient;
  private collectionReady?: Promise<void>;

  constructor(private readonly config: KnowledgeConfig) {
    this.client = new QdrantClient({ url: config.qdrantUrl, timeout: 8000, checkCompatibility: false });
  }

  private ensure(size: number) {
    this.collectionReady ??= (async () => {
      if (!(await this.client.collectionExists(this.config.collection)).exists) {
        try {
          await this.client.createCollection(this.config.collection, { vectors: { size, distance: 'Cosine' } });
        } catch (error) {
          if (!(await this.client.collectionExists(this.config.collection)).exists) throw error;
        }
      }
    })().catch((error: unknown) => {
      this.collectionReady = undefined;
      throw error;
    });
    return this.collectionReady;
  }

  async index(accountId: string, rows: { id: string; vector: number[] }[]) {
    if (!rows.length) return;
    await this.ensure(rows[0].vector.length);
    await this.client.upsert(this.config.collection, {
      wait: true,
      points: rows.map(({ id, vector }) => ({ id, vector, payload: { accountId } })),
    });
  }

  async search(accountId: string, vector: number[]) {
    const response = await this.client.query(this.config.collection, {
      query: vector, limit: 12, score_threshold: 0.25, with_payload: false,
      filter: { must: [{ key: 'accountId', match: { value: accountId } }] },
    });
    return response.points.map((point) => String(point.id));
  }
}
