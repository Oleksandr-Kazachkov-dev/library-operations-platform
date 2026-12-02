import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { KnowledgeConfig } from '../knowledge.config';

@Injectable()
export class KnowledgeStorage implements OnApplicationShutdown {
  private readonly client: S3Client;

  constructor(private readonly config: KnowledgeConfig) {
    const accessKeyId = process.env.KNOWLEDGE_S3_ACCESS_KEY;
    const secretAccessKey = process.env.KNOWLEDGE_S3_SECRET_KEY;
    this.client = new S3Client({
      endpoint: config.storageUrl,
      region: process.env.KNOWLEDGE_S3_REGION ?? 'us-east-1',
      forcePathStyle: true,
      credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    });
  }

  async write(key: string, data: Buffer) {
    await this.client.send(new PutObjectCommand({
      Bucket: this.config.bucket, Key: key, Body: data, ContentType: 'application/octet-stream',
    }), { abortSignal: AbortSignal.timeout(12000) });
  }

  async read(key: string) {
    const object = await this.client.send(new GetObjectCommand({ Bucket: this.config.bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(12000),
    });
    if (!object.Body) throw new Error('Empty document object.');
    return Buffer.from(await object.Body.transformToByteArray());
  }

  delete(key: string) {
    return this.client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(8000),
    });
  }

  onApplicationShutdown() {
    this.client.destroy();
  }
}
