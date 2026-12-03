import { Controller, Get, Module } from '@nestjs/common';
import { CrmModule } from './crm/crm.module';
import { IdentityModule } from './identity/identity.module';
import { live } from './shared/lab.guard';
import { ShotsModule } from './shots/shots.module';
import { StreamingModule } from './streaming/streaming.module';
import { WorkspaceModule } from './workspace/workspace.module';

@Controller('api')
class StatusController {
  @Get('status')
  status() {
    return { mode: live() ? 'live' : 'demo' };
  }

  @Get('health')
  health() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [WorkspaceModule, CrmModule, IdentityModule, StreamingModule, ShotsModule],
  controllers: [StatusController],
})
export class AppModule {}
