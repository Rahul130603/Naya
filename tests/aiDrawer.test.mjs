import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAWER_HANDOFF_KEY,
  buildPortalAiUrl,
  consumeDrawerHandoff,
  formatSlugLabel,
  getDrawerContext,
  resolveDrawerLink,
  saveDrawerHandoff,
} from '../src/lib/aiDrawer.js';

function installSessionStorage() {
  const store = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  };
  return store;
}

test('formatSlugLabel formats medical condition slugs and acronyms cleanly', () => {
  assert.equal(formatSlugLabel('erectile-dysfunction'), 'Erectile Dysfunction');
  assert.equal(formatSlugLabel('sti-screening'), 'STI Screening');
  assert.equal(formatSlugLabel('zsr-circumcision'), 'ZSR Circumcision');
});

test('getDrawerContext provides page-aware prompts across languages', () => {
  const condEn = getDrawerContext('/condition/erectile-dysfunction', 'en');
  assert.equal(condEn.badge, 'Erectile Dysfunction');
  assert.ok(condEn.prompts[0].includes('Erectile Dysfunction'));

  const docTa = getDrawerContext('/consult-sexologist', 'ta');
  assert.equal(docTa.badge, 'Specialist Guide');
  assert.equal(docTa.prompts.length, 3);

  const labTanglish = getDrawerContext('/lab-tests', 'tanglish');
  assert.equal(labTanglish.badge, 'Lab Testing Help');
  assert.ok(labTanglish.prompts.some((line) => /Hormone|STI/i.test(line)));

  const home = getDrawerContext('/', 'en');
  assert.equal(home.badge, 'Confidential Care');
  assert.equal(home.prompts.length, 3);
});

test('buildPortalAiUrl builds voice, language, and conversation params', () => {
  assert.equal(
    buildPortalAiUrl({ voice: true, language: 'ta', conversationId: 'conv-42' }),
    '/ai?voice=1&lang=ta&conversationId=conv-42',
  );
  assert.equal(buildPortalAiUrl({ voice: false, language: 'tanglish' }), '/ai?lang=tanglish');
});

test('saveDrawerHandoff and consumeDrawerHandoff transfer sanitized messages once', () => {
  const store = installSessionStorage();

  saveDrawerHandoff({
    conversationId: 'conv-99',
    language: 'tanglish',
    messages: [
      { id: '1', role: 'user', content: 'Doctor pathi doubt irukku' },
      {
        id: '2',
        role: 'assistant',
        content: 'Tharaalama kelunga!',
        sources: [
          { title: 'Safe Guide', url: 'https://nayacura.com/privacy-standards' },
          { title: 'Blocked XSS', url: 'javascript:alert(1)' },
        ],
      },
      { id: '3', role: 'assistant', content: '   ' },
    ],
  });

  assert.ok(store.has(DRAWER_HANDOFF_KEY));

  const consumed = consumeDrawerHandoff();
  assert.equal(consumed.conversationId, 'conv-99');
  assert.equal(consumed.language, 'tanglish');
  assert.equal(consumed.messages.length, 2);
  assert.deepEqual(consumed.messages[1].sources, [
    { title: 'Safe Guide', url: 'https://nayacura.com/privacy-standards' },
  ]);

  assert.equal(store.has(DRAWER_HANDOFF_KEY), false);
  assert.equal(consumeDrawerHandoff(), null);
});

test('resolveDrawerLink maps /doctors to /consult-sexologist and blocks unsafe schemes', () => {
  assert.deepEqual(resolveDrawerLink('/doctors'), { type: 'internal', href: '/consult-sexologist' });
  assert.deepEqual(resolveDrawerLink('/lab-tests'), { type: 'internal', href: '/lab-tests' });
  assert.deepEqual(resolveDrawerLink('https://nayacura.com/privacy-standards'), {
    type: 'external',
    href: 'https://nayacura.com/privacy-standards',
  });
  assert.equal(resolveDrawerLink('javascript:alert(1)'), null);
  assert.equal(resolveDrawerLink('//evil.example.com'), null);
});
