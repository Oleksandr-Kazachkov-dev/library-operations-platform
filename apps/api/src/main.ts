import 'reflect-metadata';
import { Controller, Get, Module, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AccountGuard, AccountsController } from './accounts';
import { Catalog, CatalogController } from './catalog';
import { Database } from './database';
import { Notifications, NotificationsController } from './notifications';
import { GoogleCalendar } from './integrations/google-calendar';
import { IntegrationsController } from './integrations/integrations.controller';
import { TwilioVoice } from './integrations/twilio-voice';
import { InventoryGateway } from './inventory.gateway';

@Controller('api')
class HealthController {
  constructor(private readonly database: Database) {}

  @Get('health')
  async health() {
    await this.database.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
}

@Module({
  imports: [JwtModule.registerAsync({
    useFactory: () => {
      const secret = process.env.JWT_SECRET ?? '';
      if (Buffer.byteLength(secret) < 32) throw new Error('JWT_SECRET must be at least 32 bytes.');
      return { secret, signOptions: { expiresIn: '1h' } };
    },
  })],
  controllers: [HealthController, AccountsController, CatalogController, NotificationsController, IntegrationsController],
  providers: [Database, AccountGuard, Catalog, Notifications, GoogleCalendar, TwilioVoice, InventoryGateway],
})
class AppModule {}

async function start() {
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000' });
  app.enableShutdownHooks();
  const options = new DocumentBuilder().setTitle('Library Operations API').setVersion('1.0').addBearerAuth().build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, options));
  await app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');
}

void start();
