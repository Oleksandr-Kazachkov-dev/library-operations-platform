import { Injectable, ServiceUnavailableException } from '@nestjs/common';

@Injectable()
export class KnowledgeConfig {
  readonly enabled = process.env.KNOWLEDGE_ENABLED === 'true';
  readonly redisUrl = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
  readonly queue = process.env.KNOWLEDGE_QUEUE ?? 'library-knowledge';
  readonly ollamaUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
  readonly chatModel = process.env.OLLAMA_CHAT_MODEL ?? 'gemma3:4b';
  readonly embeddingModel = process.env.OLLAMA_EMBEDDING_MODEL ?? 'nomic-embed-text';
  readonly qdrantUrl = process.env.KNOWLEDGE_QDRANT_URL ?? 'http://localhost:6333';
  readonly collection = process.env.KNOWLEDGE_COLLECTION ?? 'library_knowledge_v1';
  readonly bucket = process.env.KNOWLEDGE_S3_BUCKET ?? 'library-knowledge';
  readonly storageUrl = process.env.KNOWLEDGE_S3_ENDPOINT ?? 'http://localhost:9000';

  requireEnabled() {
    if (!this.enabled) throw new ServiceUnavailableException('Knowledge Assistant is not enabled.');
  }
}
