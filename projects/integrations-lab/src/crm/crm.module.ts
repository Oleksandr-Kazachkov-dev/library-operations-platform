import { Module } from '@nestjs/common';
import { CrmController } from './crm.controller';
import { CrmService } from './crm.service';
import { HubSpotService } from './hubspot.service';
import { OdooService } from './odoo.service';

@Module({ controllers: [CrmController], providers: [CrmService, HubSpotService, OdooService] })
export class CrmModule {}
