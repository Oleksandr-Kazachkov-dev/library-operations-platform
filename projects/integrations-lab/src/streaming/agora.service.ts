import { Injectable } from '@nestjs/common';
import { RtcRole, RtcTokenBuilder } from 'agora-token';
import { randomInt } from 'node:crypto';
import { live } from '../shared/lab.guard';
import { required } from '../shared/provider-request';

@Injectable()
export class AgoraService {
  subscriber() {
    const ttl = 300;
    if (!live()) return { channel: 'demo-operations', uid: 1001, ttl, appId: null, token: null };
    const channel = required('AGORA_CHANNEL');
    const appId = required('AGORA_APP_ID');
    const uid = randomInt(1, 2 ** 31);
    const token = RtcTokenBuilder.buildTokenWithUid(
      appId, required('AGORA_APP_CERTIFICATE'), channel, uid, RtcRole.SUBSCRIBER, ttl, ttl,
    );
    return { channel, uid, ttl, appId, token };
  }
}
