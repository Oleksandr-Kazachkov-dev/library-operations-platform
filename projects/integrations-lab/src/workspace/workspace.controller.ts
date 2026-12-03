import { Controller, Get, UseGuards } from '@nestjs/common';
import { LabGuard } from '../shared/lab.guard';
import { GmailService } from './gmail.service';

@Controller('api/workspace')
@UseGuards(LabGuard)
export class WorkspaceController {
  constructor(private readonly gmail: GmailService) {}

  @Get('inbox')
  inbox() {
    return this.gmail.inbox();
  }
}
