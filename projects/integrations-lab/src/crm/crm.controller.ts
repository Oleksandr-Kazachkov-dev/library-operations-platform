import { Controller, Get, UseGuards } from '@nestjs/common';
import { LabGuard } from '../shared/lab.guard';
import { CrmService } from './crm.service';

@Controller('api/crm')
@UseGuards(LabGuard)
export class CrmController {
  constructor(private readonly crm: CrmService) {}

  @Get('reconcile')
  reconcile() {
    return this.crm.reconcile();
  }
}
