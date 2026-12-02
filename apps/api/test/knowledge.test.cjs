const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const { evaluateKnowledge } = require('../dist/knowledge/evaluation.js');
const { PrismaClient } = require('@prisma/client');
const { bm25, queryVariants, reciprocalRankFusion, splitDocument } = require('../dist/knowledge/retrieval.js');

test('parent-child excerpts, Ukrainian expansion, BM25 and reciprocal rank fusion', () => {
  const segments = splitDocument('Doc words repeated. '.repeat(240));
  assert.ok(segments.length > 4);
  assert.ok(segments.every((chunk) => chunk.text.length <= 1200 && chunk.parentText.includes(chunk.text)));
  assert.ok(queryVariants('Які години підтримки?').some((variant) => variant.includes('hours')));
  const docs = [{ id: 'support', text: 'Support hours Friday 9 to 17' }, { id: 'catalog', text: 'Catalog stock Sunday' }];
  assert.deepEqual(bm25('support hours', docs), ['support']);
  assert.deepEqual(reciprocalRankFusion([['catalog', 'support'], ['support']]), ['support', 'catalog']);
});

test('offline evaluation penalizes unsupported, missing and incomplete answers', () => {
  const metrics = evaluateKnowledge([
    { expected: 'Monday Friday', answer: 'Monday', grounded: true, citations: [{ quote: 'Open on Monday.' }] },
    { expected: 'Tuesday', answer: '', grounded: false, citations: [] },
    { answer: 'Invented policy', grounded: true, citations: [{ quote: 'Wrong.' }] },
  ]);
  assert.deepEqual(metrics, { groundedRate: 0.5, citationCoverage: 0.5, answerScore: 1 / 6 });
});

test('indexed uploads, hybrid retrieval, citations, refusal and tenant isolation', async (t) => {
  const suffix = randomBytes(6).toString('hex');
  const dbUrl = new URL(process.env.DATABASE_URL || 'postgresql://library:library@127.0.0.1:5432/library');
  const schema = 'knowledge_test_' + suffix;
  dbUrl.searchParams.set('schema', schema);
  const admin = new PrismaClient({ datasourceUrl: dbUrl.href });
  const objects = new Map();
  const vectors = new Map();
  const scopes = [];
  let exists = false;
  let rejectGrounding = false;
  let claimCount = 0;
  let app;
  let exited;
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const json = (body) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    const qdrant = (result) => json({ result, status: 'ok', time: 0 });
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);

    if (path === '/api/embed') {
      const body = JSON.parse(raw);
      return json({ model: body.model, embeddings: body.input.map(() => [1, 0, 0]), total_duration: 0 });
    }
    if (path === '/api/chat') {
      const body = JSON.parse(raw);
      const verifier = body.messages[0].content.includes('evidence verifier');
      const payload = JSON.parse(body.messages[1].content);
      if (verifier) {
        assert.match(payload.quotes[0], /Monday/);
        claimCount++;
      }
      const result = verifier ? { supported: !rejectGrounding } : {
        answer: 'Support is open Monday to Friday.', evidence: [{ label: payload.sources[0].label, quote: 'Support is open Monday to Friday.' }],
      };
      return json({ model: body.model, created_at: new Date().toISOString(), message: { role: 'assistant', content: JSON.stringify(result) }, done: true });
    }
    if (path.endsWith('/exists')) return qdrant({ exists });
    if (path.startsWith('/collections/') && req.method === 'PUT') {
      if (path.endsWith('/points')) {
        for (const point of JSON.parse(raw).points) vectors.set(point.id, point);
        return qdrant({ operation_id: 1, status: 'completed' });
      }
      exists = true;
      return qdrant(true);
    }
    if (path.endsWith('/points/query')) {
      const [scope] = JSON.parse(raw).filter.must;
      scopes.push(scope.match.value);
      return qdrant({ points: [...vectors.values()].filter((item) => item.payload.accountId === scope.match.value)
        .map(({ id }) => ({ id, version: 1, score: 0.9 })) });
    }
    if (path.startsWith('/library-knowledge/')) {
      if (req.method === 'PUT') { objects.set(path, raw); return res.end(); }
      if (req.method === 'DELETE') { objects.delete(path); return res.end(); }
      if (objects.has(path)) return res.end(objects.get(path));
    }
    res.statusCode = 404;
    return res.end();
  }).listen(0, '127.0.0.1');
  t.after(async () => {
    if (app) {
      app.kill('SIGTERM');
      const force = setTimeout(() => app.kill('SIGKILL'), 3500);
      try { await exited; } finally { clearTimeout(force); }
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    try { await admin.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE'); }
    finally { await admin.$disconnect(); }
  });

  await once(server, 'listening');
  const providerUrl = 'http://127.0.0.1:' + server.address().port;
  const portSocket = createServer().listen(0, '127.0.0.1');
  await once(portSocket, 'listening');
  const port = portSocket.address().port;
  await new Promise((resolve) => portSocket.close(resolve));
  const env = {
    ...process.env, PORT: String(port), DATABASE_URL: dbUrl.href, JWT_SECRET: randomBytes(32).toString('hex'),
    KNOWLEDGE_ENABLED: 'true', KNOWLEDGE_QUEUE: 'knowledge-test-' + suffix, KNOWLEDGE_COLLECTION: 'knowledge_test',
    OLLAMA_BASE_URL: providerUrl, KNOWLEDGE_QDRANT_URL: providerUrl, KNOWLEDGE_S3_ENDPOINT: providerUrl,
    KNOWLEDGE_S3_BUCKET: 'library-knowledge', KNOWLEDGE_S3_ACCESS_KEY: 'test-key', KNOWLEDGE_S3_SECRET_KEY: 'test-secret',
    KNOWLEDGE_NEO4J_URL: '', LIBRARY_QUEUE_NAME: 'library-test-' + suffix, AWS_REQUEST_CHECKSUM_CALCULATION: 'WHEN_REQUIRED',
  };
  execFileSync(process.execPath, ['../../node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env });
  app = spawn(process.execPath, ['dist/main.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  exited = once(app, 'exit');
  let logs = '';
  app.stdout.on('data', (data) => { logs += data; });
  app.stderr.on('data', (data) => { logs += data; });
  const origin = 'http://127.0.0.1:' + port + '/api';
  async function send(path, { method = 'GET', body, token } = {}) {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    return fetch(origin + path, { method, headers, body: body instanceof FormData ? body : JSON.stringify(body) });
  }
  async function waitFor(check) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const ready = await check().catch(() => false);
      if (ready) return;
      await delay(150);
    }
    assert.fail(logs);
  }
  await waitFor(async () => (await send('/health')).ok);
  assert.deepEqual(await (await send('/knowledge/status')).json(), { enabled: true });
  assert.equal((await send('/knowledge/documents')).status, 401);
  async function register(email) {
    const response = await send('/accounts/register', { method: 'POST', body: { email, password: 'demonstration-only', name: 'Test Reader' } });
    assert.equal(response.status, 201);
    return response.json();
  }
  const owner = await register('knowledge1@example.test');
  const other = await register('knowledge2@example.test');
  const upload = new FormData();
  upload.append('file', new Blob(['Support is open Monday to Friday. Email support for further details.']), 'support.md');
  const saved = await send('/knowledge/documents', { method: 'POST', body: upload, token: owner.token });
  assert.equal(saved.status, 201);
  const doc = await saved.json();
  await waitFor(async () => (await admin.knowledgeDocument.findUnique({ where: { id: doc.id } }))?.status === 'READY');
  assert.equal(objects.size, 1);
  assert.ok(vectors.size >= 1);
  assert.deepEqual(await (await send('/knowledge/documents', { token: other.token })).json(), []);

  const ask = (token) => send('/knowledge/answers', { method: 'POST', token, body: { question: 'When is support open?' } });
  const stream = await ask(owner.token);
  assert.match(stream.headers.get('content-type'), /text\/event-stream/);
  const answer = await stream.text();
  assert.match(answer, /Support is open Monday to Friday/);
  assert.match(answer, /support\.md/);
  assert.match(answer, /"grounded":true/);
  assert.match(answer, /event: done/);
  assert.equal(claimCount, 1);
  assert.ok(scopes.length >= 1 && scopes.every((scope) => scope === owner.account.id));
  const otherAnswer = await (await ask(other.token)).text();
  assert.match(otherAnswer, /"grounded":false/);
  assert.doesNotMatch(otherAnswer, /support\.md|Monday/);

  rejectGrounding = true;
  const refused = await (await ask(owner.token)).text();
  assert.match(refused, /"grounded":false/);
  assert.doesNotMatch(refused, /Monday/);

  const parse = (sse, expected) => {
    const frames = sse.split('\n\n');
    const source = frames.find((frame) => frame.startsWith('event: sources\n'));
    const output = frames.filter((frame) => frame.startsWith('event: delta\n'))
      .map((frame) => JSON.parse(frame.split('\ndata: ')[1])).join('');
    return { ...JSON.parse(source.split('\ndata: ')[1]), answer: output, expected };
  };
  const metrics = evaluateKnowledge([
    parse(answer, 'support open Monday to Friday'), parse(otherAnswer), parse(refused),
  ]);
  assert.deepEqual(metrics, { groundedRate: 1, citationCoverage: 1, answerScore: 1 });

});
