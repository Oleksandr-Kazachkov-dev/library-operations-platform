import { Controller, Header, HttpCode, Post, UseGuards } from '@nestjs/common';
import { LabGuard } from '../shared/lab.guard';
import { AgoraService } from './agora.service';

@Controller('api/streaming')
@UseGuards(LabGuard)
export class StreamingController {
  constructor(private readonly agora: AgoraService) {}

  @Post('subscriber-token')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  subscriberToken() {
    return this.agora.subscriber();
  }
}
