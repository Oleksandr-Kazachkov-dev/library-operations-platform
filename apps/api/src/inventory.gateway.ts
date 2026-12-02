import { Logger, OnApplicationShutdown } from '@nestjs/common';
import { OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import Redis from 'ioredis';

export const inventoryChannel = 'library:inventory:changed';
export const liveInventoryChannel = () => process.env.LIBRARY_INVENTORY_CHANNEL ?? inventoryChannel;

type InventoryNamespace = { emit(event: 'catalog.changed'): void };

@WebSocketGateway({
  namespace: '/inventory',
  cors: { origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000' },
  transports: ['websocket'],
})
export class InventoryGateway implements OnGatewayInit, OnApplicationShutdown {
  private readonly logger = new Logger(InventoryGateway.name);
  private stream?: Redis;

  afterInit(namespace: InventoryNamespace) {
    const stream = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
    const channel = liveInventoryChannel();
    this.stream = stream;
    stream.on('error', (error) => this.logger.warn(error.message));
    stream.on('message', (topic) => {
      if (topic === channel) namespace.emit('catalog.changed');
    });
    void stream.subscribe(channel).catch((error: Error) => this.logger.warn(error.message));
  }

  onApplicationShutdown() {
    this.stream?.disconnect();
  }
}
