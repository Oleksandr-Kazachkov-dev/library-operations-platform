<script setup lang="ts">
import { onMounted, ref } from 'vue';
import StreamPanel from './StreamPanel.vue';

type Inbox = { id: string; threadId: string; subject: string; from: string; date: string };
type Match = { email: string; hubspot?: { name: string }; odoo?: { name: string } };
type Shots = { shots: number; averageCarryM: number; averageBallSpeedMps: number; longestCarryM: number };
type Identity = { uid: string; verified: boolean; provider: string };
const tabs = [
  { id: 'mail', name: 'Workspace' }, { id: 'crm', name: 'CRM comparison' },
  { id: 'stream', name: 'Streaming' }, { id: 'shots', name: 'Shot analytics' }, { id: 'identity', name: 'Identity' },
] as const;
const selected = ref<(typeof tabs)[number]['id']>('mail');
const mode = ref<'demo' | 'live'>();
const key = ref('');
const inbox = ref<Inbox[]>();
const matches = ref<Match[]>();
const shots = ref<Shots>();
const identity = ref<Identity>();
const idToken = ref('');
const csv = ref('carry_m,ball_speed_mps\n142,54.2\n148,57.1\n139,53.8');
const busy = ref(false);
const error = ref('');

async function request<T>(path: string, body?: object) {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(mode.value === 'live' && key.value && { Authorization: 'Bearer ' + key.value }),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.message === 'string' ? result.message : 'Check the request and retry.');
  return result as T;
}

async function task(run: () => Promise<void>) {
  busy.value = true;
  error.value = '';
  try { await run(); }
  catch (reason) { error.value = reason instanceof Error ? reason.message : 'Request failed.'; }
  finally { busy.value = false; }
}

function loadInbox() { return task(async () => { inbox.value = await request<Inbox[]>('workspace/inbox'); }); }
function compare() { return task(async () => { matches.value = await request<Match[]>('crm/reconcile'); }); }
function analyze() { return task(async () => { shots.value = await request<Shots>('shots/summary', { csv: csv.value }); }); }
function verify() {
  return task(async () => {
    identity.value = await request<Identity>('identity/verify', { idToken: mode.value === 'demo' ? 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.ZGVtbw' : idToken.value });
  });
}

onMounted(() => task(async () => {
  mode.value = (await request<{ mode: 'demo' | 'live' }>('status')).mode;
  if (mode.value === 'demo') inbox.value = await request<Inbox[]>('workspace/inbox');
}));
</script>

<template>
  <header class="topbar"><div class="brand"><span class="mark" aria-hidden="true">IL</span> Integrations Lab</div>
    <span v-if="mode" class="status">{{ mode === 'demo' ? 'Demo data' : 'Connected services' }}</span>
  </header>
  <main>
    <div class="intro"><h1>Integration operations</h1><p>Inspect mailbox metadata, compare contacts, and run streaming, identity, and analytics demos.</p></div>
    <label v-if="mode === 'live'" class="operator">Operator key<input v-model="key" type="password" autocomplete="off"></label>
    <nav aria-label="Integration views">
      <button v-for="tab in tabs" :key="tab.id" :aria-current="selected === tab.id ? 'page' : undefined"
        @click="selected = tab.id; error = ''">{{ tab.name }}</button>
    </nav>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section v-if="selected === 'mail'" class="panel">
      <div class="section-title"><h2>Workspace inbox</h2><button @click="loadInbox" :disabled="busy">Refresh</button></div>
      <p>Gmail message headers and thread IDs from the configured mailbox.</p>
      <ul v-if="inbox?.length" class="items">
        <li v-for="item in inbox" :key="item.id"><strong>{{ item.subject || '(No subject)' }}</strong><span>{{ item.from }}</span><span class="muted">{{ item.threadId }} · {{ item.date }}</span></li>
      </ul>
      <p v-else-if="inbox">The inbox is empty.</p>
    </section>
    <section v-else-if="selected === 'crm'" class="panel">
      <div class="section-title"><h2>HubSpot and Odoo</h2><button @click="compare" :disabled="busy">Compare contacts</button></div>
      <p>Match records by normalized email and identify which system contains each contact.</p>
      <div class="scroll" v-if="matches?.length"><table><thead><tr><th>Email</th><th>HubSpot</th><th>Odoo</th></tr></thead>
        <tbody><tr v-for="item in matches" :key="item.email"><td>{{ item.email }}</td><td>{{ item.hubspot?.name || '—' }}</td><td>{{ item.odoo?.name || '—' }}</td></tr></tbody></table></div>
      <p v-else-if="matches">No comparable contacts found.</p>
    </section>
    <StreamPanel v-else-if="selected === 'stream'" :request="request" />
    <section v-else-if="selected === 'shots'" class="panel">
      <h2>Shot analytics</h2>
      <p>Paste normalized FlightScope sample data in metres and metres per second.</p>
      <form @submit.prevent="analyze"><label>Shot CSV<textarea v-model="csv" required rows="5"></textarea></label>
        <button :disabled="busy">Summarize shots</button></form>
      <dl v-if="shots" class="stats" aria-live="polite">
        <div><dt>Shots</dt><dd>{{ shots.shots }}</dd></div><div><dt>Average carry</dt><dd>{{ shots.averageCarryM }} m</dd></div>
        <div><dt>Average ball speed</dt><dd>{{ shots.averageBallSpeedMps }} m/s</dd></div><div><dt>Longest carry</dt><dd>{{ shots.longestCarryM }} m</dd></div>
      </dl>
    </section>
    <section v-else class="panel">
      <h2>Firebase identity</h2>
      <p>Verify a Firebase ID token and display only the user ID and sign-in provider.</p>
      <form @submit.prevent="verify"><label v-if="mode === 'live'">Firebase ID token<textarea v-model="idToken" required rows="3"></textarea></label>
        <button :disabled="busy">{{ mode === 'demo' ? 'Show demo identity' : 'Verify token' }}</button></form>
      <p v-if="identity" role="status">{{ identity.uid }} · {{ identity.provider }} · {{ identity.verified ? 'Verified' : 'Demo fixture' }}</p>
    </section>
  </main>
</template>
