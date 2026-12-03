const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');
const { HubSpotService } = require('../dist/crm/hubspot.service.js');
const { OdooService } = require('../dist/crm/odoo.service.js');
const { CrmService } = require('../dist/crm/crm.service.js');

async function app(t, env) {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const child = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  let logs = '';
  child.stdout.on('data', (data) => { logs += data; });
  child.stderr.on('data', (data) => { logs += data; });
  t.after(async () => { child.kill(); await exited; });
  const base = 'http://127.0.0.1:' + port;
  for (let attempt = 0; attempt < 75; attempt++) {
    if (await fetch(base + '/api/health').then((r) => r.ok, () => false)) return base;
    if (child.exitCode !== null) break;
    await delay(80);
  }
  assert.fail(logs);
}

function post(body, key) {
  return {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(key && { Authorization: 'Bearer ' + key }) },
    body: JSON.stringify(body),
  };
}

test('standalone app serves the Vue frontend and all demo endpoints without provider credentials', async (t) => {
  const base = await app(t, { LAB_LIVE_MODE: 'false' });
  assert.match(await (await fetch(base)).text(), /<title>Integrations Lab<\/title>/);
  assert.deepEqual(await (await fetch(base + '/api/status')).json(), { mode: 'demo' });
  const inbox = await (await fetch(base + '/api/workspace/inbox')).json();
  assert.match(inbox[0].subject, /Demo pilot/);
  const contacts = await (await fetch(base + '/api/crm/reconcile')).json();
  assert.equal(contacts.length, 3);
  assert.equal(contacts.filter((item) => item.hubspot && item.odoo).length, 1);
  assert.equal((await (await fetch(base + '/api/streaming/subscriber-token', post({}))).json()).token, null);
  const identity = await (await fetch(base + '/api/identity/verify', post({ idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.ZGVtbw' }))).json();
  assert.equal(identity.verified, false);
  assert.equal((await fetch(base + '/api/identity/verify', post({ idToken: 'not-a-token' }))).status, 400);
  const result = await (await fetch(base + '/api/shots/summary', post({ csv: 'carry_m,ball_speed_mps\n140,55\n150,57' }))).json();
  assert.deepEqual(result, { shots: 2, averageCarryM: 145, averageBallSpeedMps: 56, longestCarryM: 150 });
  assert.equal((await fetch(base + '/api/shots/summary', post({ csv: 'carry_m,ball_speed_mps\n-1,12' }))).status, 400);
});

test('operator authorization gates connected endpoints and Agora signs a short-lived viewer ticket locally', async (t) => {
  const key = 'synthetic-operator-key-for-testing';
  const base = await app(t, {
    LAB_LIVE_MODE: 'true', LAB_OPERATOR_KEY: key, AGORA_APP_ID: 'a'.repeat(32),
    AGORA_APP_CERTIFICATE: 'b'.repeat(32), AGORA_CHANNEL: 'integration-lab-test',
  });
  assert.equal((await fetch(base + '/api/workspace/inbox')).status, 401);
  assert.equal((await fetch(base + '/api/streaming/subscriber-token', post({}, 'wrong-key'))).status, 401);
  const response = await fetch(base + '/api/streaming/subscriber-token', post({}, key));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const ticket = await response.json();
  assert.equal(ticket.channel, 'integration-lab-test');
  assert.equal(ticket.ttl, 300);
  assert.match(ticket.token, /^007/);
});

test('CRM adapters use provider read endpoints and reconcile case-insensitive email addresses', async (t) => {
  const env = {
    LAB_LIVE_MODE: 'true', HUBSPOT_ACCESS_TOKEN: 'synthetic-hubspot-token',
    ODOO_API_KEY: 'synthetic-odoo-key', ODOO_BASE_URL: 'https://odoo.example.test', ODOO_DATABASE: 'fixture-db',
  };
  const saved = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    requests.push(url.pathname);
    if (url.hostname === 'api.hubapi.com') {
      assert.equal(options.headers.Authorization, 'Bearer synthetic-hubspot-token');
      return Response.json({ results: [{ id: 'h1', properties: { firstname: 'Demo', email: 'READER@example.test' } }] });
    }
    assert.equal(options.headers['X-Odoo-Database'], 'fixture-db');
    assert.deepEqual(JSON.parse(options.body).fields, ['id', 'name', 'email']);
    return Response.json([{ id: 2, name: 'Demo Reader', email: 'reader@example.test' }]);
  });
  const records = await new CrmService(new HubSpotService(), new OdooService()).reconcile();
  assert.deepEqual(requests.sort(), ['/crm/v3/objects/contacts', '/json/2/res.partner/search_read']);
  assert.deepEqual(records.map((row) => [row.email, row.hubspot.id, row.odoo.id]), [['reader@example.test', 'h1', '2']]);
});
