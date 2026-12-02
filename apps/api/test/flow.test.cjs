const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const { io } = require('socket.io-client');
const twilio = require('twilio');
const Stripe = require('stripe');
const { PaymentsRepository } = require('../dist/payments/payments.repository.js');
const { PrismaClient } = require('@prisma/client');

test('search, reservations, live notifications, signed billing webhooks, idempotency and ownership', async (t) => {
  const instance = randomBytes(6).toString('hex');
  const schema = 'test_' + instance;
  const url = new URL(process.env.DATABASE_URL || 'postgresql://library:library@127.0.0.1:5432/library');
  url.searchParams.set('schema', schema);
  const admin = new PrismaClient({ datasourceUrl: url.href });
  const env = {
    ...process.env,
    DATABASE_URL: url.href,
    REDIS_URL: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    LIBRARY_QUEUE_NAME: 'library-test-' + instance,
    JWT_SECRET: randomBytes(32).toString('hex'),
    LIBRARY_INVENTORY_CHANNEL: 'library-test-' + instance,
    GOOGLE_CALENDAR_ID: '',
    TWILIO_ACCOUNT_SID: 'AC' + '1'.repeat(32),
    TWILIO_API_KEY_SID: 'SK' + '2'.repeat(32),
    TWILIO_API_KEY_SECRET: 'test-only-fake-api-key',
    TWILIO_AUTH_TOKEN: 'test-only-fake-auth-token',
    TWILIO_TWIML_APP_SID: 'AP' + '3'.repeat(32),
    TWILIO_VOICE_WEBHOOK_URL: 'https://library.example.test/api/integrations/twilio/voice',
    STRIPE_SECRET_KEY: 'sk_test_local_fixture',
    STRIPE_WEBHOOK_SECRET: 'whsec_local_fixture',
    STRIPE_MONTHLY_PRICE_ID: 'price_local_fixture',
    PAYPAL_CLIENT_ID: '',
  };
  t.after(async () => {
    try {
      await admin.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    } finally { await admin.$disconnect(); }
  });

  execFileSync(process.execPath, ['../../node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env });
  execFileSync(process.execPath, ['prisma/seed.cjs'], { env });

  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  const processApi = spawn(process.execPath, ['dist/main.js'], { env: { ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = once(processApi, 'exit');
  let logs = '';
  processApi.stdout.on('data', (data) => { logs += data; });
  processApi.stderr.on('data', (data) => { logs += data; });
  t.after(async () => {
    processApi.kill('SIGTERM');
    const force = setTimeout(() => processApi.kill('SIGKILL'), 4000);
    try { await exited; } finally { clearTimeout(force); }
  });

  function send(path, { method = 'GET', body, token, signal, headers = {} } = {}) {
    if (body) headers['Content-Type'] ??= 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch('http://127.0.0.1:' + port + '/api' + path, { method, headers, body: body instanceof URLSearchParams ? body : JSON.stringify(body), signal });
  }

  let ready = false;
  for (let attempt = 0; attempt < 100 && processApi.exitCode === null; attempt++) {
    if (await send('/health').then((r) => r.ok, () => false)) { ready = true; break; }
    await delay(100);
  }
  assert.ok(ready, logs);
  const search = await send('/books?q=accelerate');
  assert.equal(search.status, 200);
  assert.match(search.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  const { books } = await search.json();
  assert.equal(books.length, 1);
  assert.equal(books[0].availableCopies, 1);
  const endpoint = '/books/' + books[0].id + '/reservations';
  assert.equal((await send(endpoint, { method: 'POST' })).status, 401);

  const firstUser = { name: 'Reader One', email: 'one@example.test', password: 'demonstration-only' };
  const secondUser = { name: 'Reader Two', email: 'two@example.test', password: 'demonstration-only' };
  async function register(body) {
    const response = await send('/accounts/register', { method: 'POST', body });
    assert.equal(response.status, 201);
    return response.json();
  }
  const first = await register(firstUser);
  const second = await register(secondUser);
  assert.equal(first.account.passwordHash, undefined);
  const login = await send('/accounts/login', { method: 'POST', body: { email: firstUser.email, password: firstUser.password } });
  assert.equal(login.status, 200);

  const status = await send('/integrations/status');
  assert.deepEqual(await status.json(), { googleCalendar: false, twilioVoice: true });
  assert.equal((await send('/integrations/twilio/voice-token', { method: 'POST' })).status, 401);
  const voice = await send('/integrations/twilio/voice-token', { method: 'POST', token: first.token });
  assert.equal(voice.status, 200);
  assert.equal(voice.headers.get('cache-control'), 'no-store');
  const { token } = await voice.json();
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
  assert.equal(claims.grants.identity, 'library-' + first.account.id);
  assert.equal(claims.grants.voice.outgoing.application_sid, env.TWILIO_TWIML_APP_SID);
  assert.equal(claims.exp - claims.iat, 300);

  const params = { AccountSid: env.TWILIO_ACCOUNT_SID, CallSid: 'CA' + '4'.repeat(32) };
  const webhook = (signature) => send('/integrations/twilio/voice', {
    method: 'POST', body: new URLSearchParams(params),
    headers: { 'X-Twilio-Signature': signature, 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  assert.equal((await webhook('invalid-signature')).status, 403);
  const signed = await webhook(twilio.getExpectedTwilioSignature(env.TWILIO_AUTH_TOKEN, env.TWILIO_VOICE_WEBHOOK_URL, params));
  assert.equal(signed.status, 200);
  assert.match(signed.headers.get('content-type'), /text\/xml/);
  const xml = await signed.text();
  assert.match(xml, /<Say>Welcome to the Library Operations desk/);
  assert.doesNotMatch(xml, /<Dial/);

  const socket = io('http://127.0.0.1:' + port + '/inventory', {
    transports: ['websocket'], autoConnect: false, reconnection: false,
  });
  t.after(() => socket.close());
  const connected = once(socket, 'connect', { signal: AbortSignal.timeout(6000) });
  socket.connect();
  await connected;
  const catalogChanged = once(socket, 'catalog.changed', { signal: AbortSignal.timeout(8000) });

  const attempts = await Promise.all([
    send(endpoint, { method: 'POST', token: first.token }),
    send(endpoint, { method: 'POST', token: second.token }),
  ]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409]);
  const winner = attempts[0].ok ? first : second;
  const loser = attempts[0].ok ? second : first;
  const reservation = await attempts.find((response) => response.ok).json();
  assert.equal((await admin.book.findUnique({ where: { id: books[0].id } })).availableCopies, 0);

  const abort = new AbortController();
  const stream = await send('/notifications/stream', { token: winner.token, signal: abort.signal });
  assert.match(stream.headers.get('content-type'), /text\/event-stream/);
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
  const streamDeadline = setTimeout(() => abort.abort(), 8000);
  let frames = '';
  try {
    while (!frames.includes('BOOK_RESERVED')) {
      const { value, done } = await reader.read();
      if (done) break;
      frames += value;
    }
  } finally {
    clearTimeout(streamDeadline);
    abort.abort();
    reader.releaseLock();
  }
  assert.match(frames, /BOOK_RESERVED/);
  await catalogChanged;
  socket.close();
  assert.deepEqual(await (await send('/notifications', { token: loser.token })).json(), []);

  const close = '/reservations/' + reservation.id + '/return';
  assert.equal((await send(close, { method: 'POST', token: loser.token })).status, 404);
  const returns = await Promise.all([
    send(close, { method: 'POST', token: winner.token }),
    send(close, { method: 'POST', token: winner.token }),
  ]);
  assert.deepEqual(returns.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await admin.book.findUnique({ where: { id: books[0].id } })).availableCopies, 1);

  const multi = await admin.book.findUnique({ where: { slug: 'database-internals' } });
  const duplicate = '/books/' + multi.id + '/reservations';
  assert.equal((await send(duplicate, { method: 'POST', token: first.token })).status, 201);
  assert.equal((await send(duplicate, { method: 'POST', token: first.token })).status, 409);
  assert.equal((await admin.book.findUnique({ where: { id: multi.id } })).availableCopies, multi.availableCopies - 1);

  const sandboxOptions = await send('/payments/options');
  assert.deepEqual(await sandboxOptions.json(), {
    stripe: { oneTime: true, subscription: true },
    paypal: { oneTime: false, subscription: false },
  });
  const payments = new PaymentsRepository(admin);
  const checkout = { provider: 'STRIPE', kind: 'SUBSCRIPTION', idempotencyKey: randomUUID() };
  const [payment, retry] = await Promise.all([
    payments.start(first.account.id, checkout),
    payments.start(first.account.id, checkout),
  ]);
  assert.equal(payment.id, retry.id);
  assert.equal((await send('/payments/' + payment.id + '/cancel', { method: 'POST', token: second.token })).status, 404);
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  const now = Math.floor(Date.now() / 1000);
  function stripeEvent(eventId, type, status, created) {
    return {
      id: eventId, type, created, data: { object: {
        id: 'sub_test_demo', object: 'subscription', status, metadata: { paymentId: payment.id },
      } },
    };
  }
  async function sendStripe(event, valid = true) {
    const payload = JSON.stringify(event);
    const signature = valid ? stripe.webhooks.generateTestHeaderString({ payload, secret: env.STRIPE_WEBHOOK_SECRET }) : 'invalid';
    return fetch('http://127.0.0.1:' + port + '/api/payments/webhooks/stripe', {
      method: 'POST', body: payload, headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature },
    });
  }
  const created = stripeEvent('evt_test_created', 'customer.subscription.created', 'active', now);
  assert.equal((await sendStripe(created, false)).status, 400);
  const repeats = await Promise.all([sendStripe(created), sendStripe(created)]);
  assert.deepEqual(repeats.map(({ status }) => status), [200, 200]);
  assert.equal(await admin.paymentEvent.count(), 1);
  assert.equal((await admin.payment.findUnique({ where: { id: payment.id } })).status, 'ACTIVE');
  assert.equal((await sendStripe(stripeEvent('evt_test_canceled', 'customer.subscription.deleted', 'canceled', now + 2))).status, 200);
  assert.equal((await sendStripe(stripeEvent('evt_test_delayed', 'customer.subscription.updated', 'active', now + 1))).status, 200);
  assert.equal((await admin.payment.findUnique({ where: { id: payment.id } })).status, 'CANCELED');
  assert.equal((await (await send('/payments', { token: first.token })).json()).length, 1);
  assert.deepEqual(await (await send('/payments', { token: second.token })).json(), []);
  assert.match(logs, /http.request/);
  assert.match(logs, /payment.webhook/);
  assert.doesNotMatch(logs, /demonstration-only|whsec_local_fixture|Stripe-Signature/);

});
