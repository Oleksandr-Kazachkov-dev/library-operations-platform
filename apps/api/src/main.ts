import 'reflect-metadata';
import { ConsoleLogger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function start() {
  const app = await NestFactory.create(AppModule, { rawBody: true, logger: new ConsoleLogger({ json: true }) });
  app.use(helmet());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000', exposedHeaders: ['X-Request-Id'] });
  app.enableShutdownHooks();
  const options = new DocumentBuilder().setTitle('Library Operations API').setVersion('1.0').addBearerAuth().build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, options));
  await app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');
}

void start();
