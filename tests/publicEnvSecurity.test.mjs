import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicEnvironment, assertNoClientSecrets, clientSecretGuard } from '../scripts/public-env.mjs';

test('permits the current public URLs and demo switch without exposing server settings', () => {
  assert.doesNotThrow(() => assertPublicEnvironment({
    VITE_API_URL: '/api', VITE_ROOM_API_URL: 'https://rooms.example.com',
    VITE_NOTIFY_URL: '', VITE_TURN_URL: 'turn:turn.example.com:3478',
    VITE_DEMO_BOOKING_PREVIEW: 'true', LLM_API_KEY: 'server-only-example',
  }));
});

for (const name of ['VITE_LLM_API_KEY', 'VITE_NOTIFY_TOKEN', 'VITE_TURN_CREDENTIAL', 'VITE_DATABASE_URL']) {
  test(`rejects ${name} without printing the supplied credential`, () => {
    const secret = 'synthetic-sensitive-value-123456';
    assert.throws(() => assertPublicEnvironment({ [name]: secret }), error =>
      error.message.includes(name) && !error.message.includes(secret));
  });
}

for (const value of ['https://user:password@example.com/api', 'https://example.com/api?api_key=synthetic', 'https://example.com/api?token=synthetic']) {
  test('rejects credentials embedded in a public URL', () => {
    assert.throws(() => assertPublicEnvironment({ VITE_API_URL: value }));
  });
}

test('rejects a secret key placed in an otherwise approved variable', () => {
  assert.throws(() => assertPublicEnvironment({ VITE_NOTIFY_URL: `sk-proj-${'A'.repeat(32)}` }));
});

test('blocks a hardcoded secret in a generated frontend chunk without echoing it', () => {
  const secret = `sk-proj-${'B'.repeat(32)}`;
  assert.throws(() => clientSecretGuard().generateBundle({}, {
    'app.js': { type: 'chunk', code: `const key="${secret}";` },
  }), error => error.message.includes('app.js') && !error.message.includes(secret));
});

test('blocks custom configured backend credentials even when their format is unknown', () => {
  const secret = 'synthetic-provider-value-123456';
  assert.throws(() => assertNoClientSecrets(`const key="${secret}"`, 'app.js', { FAST2SMS_API_KEY: secret }));
  assert.doesNotThrow(() => assertNoClientSecrets('const api="/api"', 'app.js', {}));
});
