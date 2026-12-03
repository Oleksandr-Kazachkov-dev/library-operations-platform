<script setup lang="ts">
import type { IAgoraRTCClient } from 'agora-rtc-sdk-ng';
import { nextTick, onBeforeUnmount, ref } from 'vue';

type Ticket = { channel: string; uid: number; ttl: number; appId: string | null; token: string | null };
const props = defineProps<{ request: <T>(path: string, body?: object) => Promise<T> }>();
const ticket = ref<Ticket>();
const connected = ref(false);
const busy = ref(false);
const error = ref('');
const player = ref<HTMLDivElement>();
let client: IAgoraRTCClient | undefined;
let disposed = false;

async function leave() {
  const active = client;
  client = undefined;
  connected.value = false;
  await active?.leave().catch(() => undefined);
}

async function start() {
  busy.value = true;
  error.value = '';
  try {
    const result = await props.request<Ticket>('streaming/subscriber-token', {});
    if (disposed) return;
    ticket.value = result;
    if (!result.appId || !result.token) return;
    const { default: AgoraRTC } = await import('agora-rtc-sdk-ng');
    if (disposed) return;
    const active = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
    client = active;
    const videos = new Map<number | string, HTMLElement>();
    active.on('user-published', (user, kind) => {
      if (kind === 'datachannel') return;
      void active.subscribe(user, kind).then(async () => {
        if (disposed || client !== active) return;
        if (kind === 'audio') user.audioTrack?.play();
        if (kind === 'video' && user.videoTrack) {
          await nextTick();
          let tile = videos.get(user.uid);
          if (!tile && player.value) {
            tile = document.createElement('div');
            tile.className = 'video-tile';
            player.value.appendChild(tile);
            videos.set(user.uid, tile);
          }
          if (tile) user.videoTrack.play(tile);
        }
      }).catch(() => { error.value = 'A stream could not be played.'; });
    });
    const removeVideo = (uid: number | string) => {
      videos.get(uid)?.remove();
      videos.delete(uid);
    };
    active.on('user-unpublished', (user, kind) => { if (kind === 'video') removeVideo(user.uid); });
    active.on('user-left', (user) => removeVideo(user.uid));
    active.on('token-privilege-did-expire', () => {
      error.value = 'The viewer session expired. Join again to continue watching.';
      void leave();
    });
    await active.setClientRole('audience');
    await active.join(result.appId, result.channel, result.token, result.uid);
    if (disposed) { await active.leave().catch(() => undefined); return; }
    connected.value = true;
  } catch (reason) {
    await leave();
    if (!disposed) error.value = reason instanceof Error ? reason.message : 'The stream could not be joined.';
  } finally { busy.value = false; }
}

onBeforeUnmount(() => { disposed = true; void leave(); });
</script>

<template>
  <section class="panel">
    <div class="section-title"><h2>Agora viewer</h2><button v-if="connected" class="secondary" @click="leave">Leave channel</button>
      <button v-else :disabled="busy" @click="start">{{ busy ? 'Connecting…' : 'Join as viewer' }}</button></div>
    <p>Request a short-lived viewer session for the configured channel.</p>
    <p v-if="ticket" role="status">{{ ticket.channel }} · {{ ticket.ttl }} second session{{ ticket.token ? '' : ' · demo fixture' }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-if="connected" ref="player" class="player" aria-label="Published video streams"></div>
  </section>
</template>
