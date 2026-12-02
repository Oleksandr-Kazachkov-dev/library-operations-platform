const assert = require('node:assert/strict');
const { test } = require('node:test');
const { GoogleCalendarClient } = require('../dist/integrations/google-calendar/google-calendar.client.js');
const { GoogleCalendarService } = require('../dist/integrations/google-calendar/google-calendar.service.js');

test('calendar reminders use one stable ID and an exclusive all-day end across retries', async () => {
  const calls = [];
  let saved;
  const calendar = new GoogleCalendarClient({
    async request(request) {
      calls.push(request);
      if (request.method === 'GET') return { data: saved };
      if (saved) throw { response: { status: 409 } };
      saved = { id: request.data.id, htmlLink: 'https://calendar.google.com/calendar/event?eid=test' };
      return { data: saved };
    },
  }, 'desk@example.test');

  const create = () => calendar.ensureReminder('113dd453-03b3-4fe9-9f2d-ac82d565f257', 'Accelerate', new Date('2026-12-20T12:00:00Z'));
  const first = await create();
  assert.deepEqual(await create(), first);
  assert.match(first.eventId, /^[0-9a-v]{5,1024}$/);
  assert.equal(first.dueDate, '2027-01-03');
  assert.deepEqual(calls.map(({ method }) => method), ['POST', 'POST', 'GET']);
  assert.match(calls[0].url, /desk%40example\.test\/events$/);
  assert.deepEqual(calls[0].data.start, { date: '2027-01-03' });
  assert.deepEqual(calls[0].data.end, { date: '2027-01-04' });
  assert.equal('attendees' in calls[0].data, false);
  assert.ok(calls[2].url.endsWith('/' + first.eventId));

  saved.status = 'cancelled';
  await assert.rejects(create(), (error) => error.getStatus() === 409);
});

test('calendar reminders require an owned, active reservation before contacting Google', async () => {
  const previous = {
    GOOGLE_CALENDAR_ID: process.env.GOOGLE_CALENDAR_ID,
    GOOGLE_SERVICE_ACCOUNT_EMAIL: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
  };
  Object.assign(process.env, {
    GOOGLE_CALENDAR_ID: 'desk@example.test',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'service@example.test',
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: 'test-value-never-used',
  });
  let result = null;
  let filter;
  try {
    const calendar = new GoogleCalendarService({
      async findReminder(accountId, id) { filter = { accountId, id }; return result; },
    });
    await assert.rejects(calendar.addReminder('another-account', 'a-reservation'), (error) => error.getStatus() === 404);
    assert.deepEqual(filter, { accountId: 'another-account', id: 'a-reservation' });
    result = { id: 'a-reservation', status: 'RETURNED' };
    await assert.rejects(calendar.addReminder('account', 'a-reservation'), (error) => error.getStatus() === 409);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
