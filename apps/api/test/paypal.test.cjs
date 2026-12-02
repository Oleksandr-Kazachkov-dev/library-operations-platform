const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PayPalPaymentsService } = require('../dist/payments/providers/paypal-payments.service.js');

test('PayPal uses Sandbox checkout, recurring plans, capture and verified webhook requests', async (t) => {
  const values = {
    PAYPAL_CLIENT_ID: 'fixture-client', PAYPAL_CLIENT_SECRET: 'fixture-secret',
    PAYPAL_WEBHOOK_ID: 'fixture-webhook', PAYPAL_MONTHLY_PLAN_ID: 'P-demo',
  };
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const calls = [];
  let verify = 'SUCCESS';
  let captureStatus = 'PENDING';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { pathname, origin } = new URL(url);
    assert.equal(origin, 'https://api-m.sandbox.paypal.com');
    const body = pathname.endsWith('/token') || !options.body ? undefined : JSON.parse(options.body);
    calls.push({ pathname, body, headers: new Headers(options.headers) });
    if (pathname.endsWith('/token')) return Response.json({ access_token: 'fixture-token', expires_in: 300 });
    if (pathname.endsWith('/verify-webhook-signature')) return Response.json({ verification_status: verify });
    if (pathname.endsWith('/cancel')) return new Response(null, { status: 204 });
    if (pathname.endsWith('/I-demo')) return Response.json({ status: 'ACTIVE' });
    if (pathname.endsWith('/O-demo')) return Response.json({ status: 'APPROVED' });
    if (pathname.endsWith('/capture')) {
      return Response.json({ status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ status: captureStatus }] } }] });
    }
    const recurring = pathname.endsWith('/subscriptions');
    return Response.json({
      id: recurring ? 'I-demo' : 'O-demo',
      links: [{ href: 'https://www.sandbox.paypal.com/checkoutnow', rel: recurring ? 'approve' : 'payer-action' }],
    });
  });

  const paypal = new PayPalPaymentsService();
  const returnUrl = 'http://localhost:3000/?payment=demo';
  const single = await paypal.checkout('local-one', 'ONE_TIME', returnUrl);
  const recurring = await paypal.checkout('local-month', 'SUBSCRIPTION', returnUrl);
  assert.equal(single.externalId, 'O-demo');
  assert.equal(recurring.subscriptionId, 'I-demo');
  assert.equal(calls[1].headers.get('PayPal-Request-Id'), 'local-one');
  assert.equal(calls[1].body.purchase_units[0].amount.value, '5.00');
  assert.equal(calls[2].body.plan_id, 'P-demo');
  assert.equal(await paypal.capture('O-demo', 'local-one'), false);
  captureStatus = 'COMPLETED';
  assert.equal(await paypal.capture('O-demo', 'local-one'), true);
  await paypal.cancel('I-demo');

  const headers = Object.fromEntries(['auth-algo', 'cert-url', 'transmission-id', 'transmission-sig', 'transmission-time']
    .map((key) => ['paypal-' + key, 'fixture']));
  const activated = {
    id: 'WH-demo', event_type: 'BILLING.SUBSCRIPTION.ACTIVATED', create_time: '2026-12-02T00:00:00Z',
    resource: { id: 'I-demo', custom_id: 'local-month' },
  };
  const event = await paypal.decode(activated, headers);
  assert.equal(event.status, 'ACTIVE');
  assert.equal(event.subscriptionId, 'I-demo');
  assert.deepEqual(calls.at(-1).body.webhook_event, activated);
  assert.equal(calls.at(-1).body.webhook_id, 'fixture-webhook');
  verify = 'FAILURE';
  await assert.rejects(paypal.decode(activated, headers), (error) => error.getStatus() === 400);
  assert.equal(calls.filter(({ pathname }) => pathname.endsWith('/token')).length, 1);
});
