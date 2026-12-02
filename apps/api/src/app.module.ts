import { Module } from '@nestjs/common';
import { AccountsModule } from './accounts/accounts.module';
import { CatalogModule } from './catalog/catalog.module';
import { HealthModule } from './health/health.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { InventoryModule } from './inventory/inventory.module';
import { LoggingModule } from './logging/logging.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PaymentsModule } from './payments/payments.module';
import { ReservationsModule } from './reservations/reservations.module';

@Module({
  imports: [
    AccountsModule, CatalogModule, ReservationsModule, NotificationsModule, InventoryModule,
    IntegrationsModule, PaymentsModule, KnowledgeModule, HealthModule, LoggingModule,
  ],
})
export class AppModule {}
