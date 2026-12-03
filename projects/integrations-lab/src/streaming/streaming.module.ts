import { Module } from '@nestjs/common';
import { AgoraService } from './agora.service';
import { StreamingController } from './streaming.controller';

@Module({ controllers: [StreamingController], providers: [AgoraService] })
export class StreamingModule {}
