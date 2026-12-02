import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { DatabaseModule } from '../database/database.module';
import { KnowledgeConfig } from './knowledge.config';
import { KnowledgeController } from './knowledge.controller';
import { KnowledgeIngestionWorker } from './knowledge-ingestion.worker';
import { KnowledgeRepository } from './knowledge.repository';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeGraph } from './providers/knowledge-graph.service';
import { KnowledgeModel } from './providers/knowledge-model.service';
import { KnowledgeStorage } from './providers/knowledge-storage.service';
import { KnowledgeVectors } from './providers/knowledge-vectors.service';

@Module({
  imports: [AccountsModule, DatabaseModule],
  controllers: [KnowledgeController],
  providers: [
    KnowledgeConfig, KnowledgeRepository, KnowledgeService, KnowledgeIngestionWorker,
    KnowledgeGraph, KnowledgeModel, KnowledgeStorage, KnowledgeVectors,
  ],
})
export class KnowledgeModule {}
