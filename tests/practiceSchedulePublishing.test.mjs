import test from 'node:test';
import assert from 'node:assert/strict';
import { pushSchedule } from '../src/lib/practiceSchedule.js';

const schedule = {
  slotMinutes: 30,
  modes: { online: { start: '09:00', end: '10:00' } },
  days: { Monday: { online: true } },
};

test('publishing requires both schedule persistence and authoritative availability success', async (t) => {
  for (const status of [401, 403, 500, 'offline', 200]) {
    await t.test(`availability response ${status}`, async () => {
      const events = [];
      const requests = [];
      const original = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch };
      globalThis.window = { dispatchEvent: (event) => events.push(event.type) };
      globalThis.document = { cookie: 'nayacura_csrf=synthetic-token' };
      globalThis.fetch = async (url, options) => {
        requests.push({ url, options });
        if (url === '/api/practice-schedule') return { ok: true };
        if (status === 'offline') throw new Error('Offline');
        return { ok: status === 200, status };
      };
      try {
        assert.equal(await pushSchedule(schedule, 'Synthetic Clinician', { immediate: true }), status === 200);
        assert.equal(requests.length, 2);
        assert.deepEqual(JSON.parse(requests[1].options.body).windows, [
          { weekday: 1, startMinute: 540, endMinute: 600, mode: 'ONLINE', slotMinutes: 30 },
        ]);
        assert.deepEqual(events, status === 200 ? ['nayacura:availability-published'] : []);
      } finally {
        Object.assign(globalThis, original);
      }
    });
  }
});

test('failed practice schedule write does not publish availability', async () => {
  const original = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch };
  const requests = [];
  globalThis.window = {};
  globalThis.document = { cookie: 'nayacura_csrf=synthetic-token' };
  globalThis.fetch = async (url) => { requests.push(url); return { ok: false, status: 403 }; };
  try {
    assert.equal(await pushSchedule(schedule, 'Synthetic Clinician', { immediate: true }), false);
    assert.deepEqual(requests, ['/api/practice-schedule']);
  } finally {
    Object.assign(globalThis, original);
  }
});
