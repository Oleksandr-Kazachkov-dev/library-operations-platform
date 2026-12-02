import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import neo4j, { Driver } from 'neo4j-driver';

@Injectable()
export class KnowledgeGraph implements OnApplicationShutdown {
  private readonly driver?: Driver;
  private readonly logger = new Logger(KnowledgeGraph.name);

  constructor() {
    const url = process.env.KNOWLEDGE_NEO4J_URL;
    const password = process.env.KNOWLEDGE_NEO4J_PASSWORD;
    if (url && password) this.driver = neo4j.driver(url, neo4j.auth.basic('neo4j', password), { connectionTimeout: 2500 });
  }

  async index(accountId: string, documentId: string, name: string, topics: string[]) {
    if (!this.driver || !topics.length) return;
    const session = this.driver.session();
    try {
      await session.run(
        'MERGE (d:LibraryDocument {id:$documentId, accountId:$accountId}) SET d.name=$name ' +
        'WITH d UNWIND $topics AS term MERGE (t:LibraryTopic {term:term, accountId:$accountId}) MERGE (d)-[:MENTIONS]->(t)',
        { accountId, documentId, name, topics }, { timeout: 2500 },
      );
    } catch {
      this.logger.warn({ event: 'knowledge.graph_index_failed' });
    } finally { await session.close(); }
  }

  async related(accountId: string, documentIds: string[]) {
    if (!this.driver || !documentIds.length) return [];
    const session = this.driver.session({ defaultAccessMode: neo4j.session.READ });
    try {
      const result = await session.run(
        'MATCH (d:LibraryDocument {accountId:$accountId})-[:MENTIONS]->(t:LibraryTopic {accountId:$accountId})<-[:MENTIONS]-(other:LibraryDocument {accountId:$accountId}) ' +
        'WHERE d.id IN $documentIds AND NOT other.id IN $documentIds ' +
        'RETURN other.name AS name, count(DISTINCT t) AS shared ORDER BY shared DESC, name LIMIT 4',
        { accountId, documentIds }, { timeout: 2500 },
      );
      return result.records.map((row) => row.get('name') as string);
    } catch {
      this.logger.warn({ event: 'knowledge.graph_query_failed' });
      return [];
    } finally { await session.close(); }
  }

  onApplicationShutdown() {
    return this.driver?.close();
  }
}
