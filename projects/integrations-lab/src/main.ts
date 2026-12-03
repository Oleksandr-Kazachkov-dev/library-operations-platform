import 'reflect-metadata';
import { ConsoleLogger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { live } from './shared/lab.guard';

async function start() {
  if (live() && (process.env.LAB_OPERATOR_KEY?.length ?? 0) < 24) {
    throw new Error('Set LAB_OPERATOR_KEY to at least 24 characters in live mode.');
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: new ConsoleLogger({ json: true }) });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  app.useStaticAssets(resolve(__dirname, '../web/dist'));
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 4100), process.env.HOST ?? '127.0.0.1');
}

void start();
