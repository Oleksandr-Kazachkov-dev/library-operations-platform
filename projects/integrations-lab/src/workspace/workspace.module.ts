import { Module } from '@nestjs/common';
import { GmailService } from './gmail.service';
import { WorkspaceController } from './workspace.controller';

@Module({ controllers: [WorkspaceController], providers: [GmailService] })
export class WorkspaceModule {}
