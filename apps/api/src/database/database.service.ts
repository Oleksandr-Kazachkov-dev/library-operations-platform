import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class Database extends PrismaClient implements OnModuleInit, OnApplicationShutdown {
  onModuleInit() {
    return this.$connect();
  }

  onApplicationShutdown() {
    return this.$disconnect();
  }
}
