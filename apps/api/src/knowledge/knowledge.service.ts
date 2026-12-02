import { BadGatewayException, BadRequestException, HttpException, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { KnowledgeConfig } from './knowledge.config';
import { KnowledgeRepository } from './knowledge.repository';
import { Answer, Citation, DocumentFormat, Evidence, unknownAnswer, Upload } from './knowledge.types';
import { KnowledgeStorage } from './providers/knowledge-storage.service';
import { KnowledgeModel } from './providers/knowledge-model.service';
import { KnowledgeGraph } from './providers/knowledge-graph.service';
import { KnowledgeVectors } from './providers/knowledge-vectors.service';
import { bm25, queryVariants, reciprocalRankFusion } from './retrieval';

const formats = new Set<DocumentFormat>(['pdf', 'docx', 'md', 'txt']);
const fallback: Answer = { answer: unknownAnswer, citations: [], related: [], grounded: false };
const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly config: KnowledgeConfig,
    private readonly repository: KnowledgeRepository,
    private readonly storage: KnowledgeStorage,
    private readonly model: KnowledgeModel,
    private readonly vectors: KnowledgeVectors,
    private readonly graph: KnowledgeGraph,
  ) {}

  enabled() {
    return this.config.enabled;
  }

  requireEnabled() {
    this.config.requireEnabled();
  }

  list(accountId: string) {
    this.requireEnabled();
    return this.repository.list(accountId);
  }

  async upload(accountId: string, file?: Upload) {
    this.requireEnabled();
    if (!file?.buffer.length) throw new BadRequestException('Upload a nonempty document.');
    const name = basename(file.originalname.replaceAll('\\', '/')).trim().slice(0, 180);
    const format = extname(name).slice(1).toLowerCase() as DocumentFormat;
    if (!formats.has(format)) throw new BadRequestException('Choose a PDF, DOCX, Markdown, or TXT file.');
    const id = randomUUID();
    const key = accountId + '/' + id;
    try {
      await this.storage.write(key, file.buffer);
    } catch {
      this.logger.warn({ event: 'knowledge.storage_write_failed' });
      throw new BadGatewayException('The document could not be stored.');
    }
    try {
      return await this.repository.create(id, accountId, name, key, format);
    } catch (error) {
      await this.storage.delete(key).catch(() => this.logger.warn({ event: 'knowledge.storage_cleanup_failed', documentId: id }));
      throw error;
    }
  }

  async ask(accountId: string, question: string, signal?: AbortSignal): Promise<Answer> {
    this.requireEnabled();
    if (this.inFlight.has(accountId)) throw new HttpException('Wait for your current answer to finish.', 429);
    this.inFlight.add(accountId);
    try {
      const corpus = await this.repository.lexical(accountId);
      if (!corpus.length) return fallback;
      signal?.throwIfAborted();

      const variants = queryVariants(question);
      const lexical = variants.map((variant) => bm25(variant, corpus));
      const embeddings = await this.model.embed(variants);
      signal?.throwIfAborted();
      const semantic = await Promise.all(embeddings.map((vector) => this.vectors.search(accountId, vector)));
      const ready = new Set(corpus.map(({ id }) => id));
      const ids = reciprocalRankFusion([...lexical, ...semantic.map((ranking) => ranking.filter((id) => ready.has(id)))]);
      if (!ids.length) return fallback;

      const retrieved = await this.repository.sources(accountId, ids);
      const sources = ids.map((id) => retrieved.find((source) => source.id === id)).filter((source): source is Evidence => Boolean(source));
      if (!sources.length) return fallback;
      const context = JSON.stringify(sources.map((source, index) => ({ label: index + 1, title: source.name, text: source.parentText })));
      const draft = await this.model.draft(question, context, signal);
      const citations: Citation[] = [];
      for (const { label, quote } of draft.evidence) {
        const source = sources[label - 1];
        const exact = normalize(quote);
        if (!source || exact.length < 12 || !normalize(source.parentText).includes(exact)) return fallback;
        citations.push({ id: source.id, documentId: source.documentId, name: source.name, chunk: source.ordinal + 1, quote: exact });
      }
      if (!draft.answer.trim() || !citations.length) return fallback;
      const verdict = await this.model.check(question, draft.answer, citations.map(({ quote }) => quote), signal);
      if (!verdict.supported) return fallback;

      const related = await this.graph.related(accountId, [...new Set(citations.map(({ documentId }) => documentId))]);
      return { answer: draft.answer, citations, related, grounded: true };
    } catch (error) {
      if (signal?.aborted || error instanceof HttpException) throw error;
      this.logger.warn({ event: 'knowledge.answer_failed' });
      throw new BadGatewayException('The Knowledge Assistant could not complete this request.');
    } finally { this.inFlight.delete(accountId); }
  }
}
