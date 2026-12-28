import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';

vi.mock('../src/config/prisma', () => ({
  prisma: {
    aIConversation: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    chatMessage: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    consentRecord: { create: vi.fn() },
    patientProfile: { updateMany: vi.fn() },
  },
}));

vi.mock('../src/utils/audit', () => ({
  audit: vi.fn(async () => undefined),
}));

import { env } from '../src/config/env';
import { aiRouter } from '../src/routes/ai';
import { errorHandler } from '../src/utils/http';

function buildAiApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/ai', aiRouter);
  app.use(errorHandler);
  return app;
}

function extractSseText(raw: string): string {
  return raw
    .split('\n\n')
    .map((event) => event.split('\n').find((line) => line.startsWith('data: ')))
    .filter((line): line is string => Boolean(line))
    .map((line) => {
      try {
        const parsed = JSON.parse(line.slice(6)) as { type?: string; token?: string };
        return parsed.type === 'token' && typeof parsed.token === 'string' ? parsed.token : '';
      } catch {
        return '';
      }
    })
    .join('');
}

describe('Naya AI routes', () => {
  it.each(['en', 'ta', 'tanglish'])('answers supported-language questions directly in %s', async language => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const response = await request(buildAiApp()).post('/api/ai/chat')
      .send({ message: 'What languages do you support?', language, consent: false }).expect(200);
    expect(response.text).toContain('"mode":"platform-info"');
    expect(extractSseText(response.text)).toContain('Tanglish');
    expect(extractSseText(response.text)).toMatch(/English|ஆங்கிலம்/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  const originalFetch = globalThis.fetch;
  const originalKey = env.LLM_API_KEY;
  const originalConfigured = env.llmConfigured;
  const originalKnowledge = env.NAYA_KNOWLEDGE_FILE;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    env.LLM_API_KEY = originalKey;
    env.llmConfigured = originalConfigured;
    env.NAYA_KNOWLEDGE_FILE = originalKnowledge;
    vi.restoreAllMocks();
  });

  it('escalates emergency terms without calling LLM', async () => {
    const app = buildAiApp();
    const res = await request(app)
      .post('/api/ai/chat')
      .send({ message: 'I want to kill myself', language: 'en', consent: false })
      .expect(200);
    expect(res.text).toContain('"mode":"safety"');
    expect(res.text).toContain('112');
  });

  it('routes medication questions to clinician referral', async () => {
    const app = buildAiApp();
    const res = await request(app)
      .post('/api/ai/chat')
      .send({ message: 'Can I take sildenafil tablets?', language: 'en', consent: false })
      .expect(200);
    expect(res.text).toContain('"mode":"medication-referral"');
    expect(extractSseText(res.text)).toContain('Find a specialist');
  });

  it('supports Specialist Guide focus and Relationship Guide mode in fallback', async () => {
    const app = buildAiApp();
    const specialistRes = await request(app)
      .post('/api/ai/chat')
      .send({
        message: 'I feel anxious about intimacy',
        language: 'en',
        mode: 'Clinical Reason',
        focus: 'specialist',
        consent: false,
      })
      .expect(200);
    expect(extractSseText(specialistRes.text)).toContain('Psychosexual Therapist');

    const relationshipRes = await request(app)
      .post('/api/ai/chat')
      .send({
        message: 'Vanakkam',
        language: 'tanglish',
        mode: 'Relationship Guide',
        focus: 'chat',
        consent: false,
      })
      .expect(200);
    expect(extractSseText(relationshipRes.text)).toContain('Relationship Guide');
  });

  it('streams LLM tokens, strips <think> tags, and emits RAG citations', async () => {
    env.LLM_API_KEY = 'test-key';
    env.llmConfigured = true;
    env.NAYA_KNOWLEDGE_FILE = resolve(__dirname, '../data/naya-reviewed-sources.json');

    const sseChunks = [
      'data: {"choices":[{"delta":{"content":"<thi"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"nk>internal reasoning</thi"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"nk>\\n\\nYou can ask about what happens at a clinic."}}]}\n\n',
      'data: [DONE]\n\n',
    ];
    let capturedSystem = '';
    globalThis.fetch = vi.fn(async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body || '{}'));
      capturedSystem = parsedBody.messages?.[0]?.content || '';
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          for (const chunk of sseChunks) controller.enqueue(encoder.encode(chunk));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }) as typeof fetch;

    const app = buildAiApp();
    const res = await request(app)
      .post('/api/ai/chat')
      .send({
        message: 'What happens at a sexual health clinic?',
        language: 'en',
        mode: 'Clinical Reason',
        focus: 'specialist',
        consent: false,
      })
      .expect(200);

    expect(capturedSystem).toContain('Mode: Clinical Reason');
    expect(capturedSystem).toContain('Active Tool Focus: Specialist Guide');
    expect(capturedSystem).toContain('NHS');
    expect(res.text).not.toContain('internal reasoning');
    expect(res.text).toContain('You can ask about what happens at a clinic.');
    expect(res.text).toContain('"type":"sources"');
    expect(res.text).toContain('https://www.nhs.uk/nhs-services/sexual-health-services/find-a-sexual-health-clinic/');
  });

  it('validates and accepts AI message feedback', async () => {
    const app = buildAiApp();
    await request(app)
      .post('/api/ai/feedback')
      .send({ messageId: 'msg-1', rating: 'up' })
      .expect(201);
    await request(app)
      .post('/api/ai/feedback')
      .send({ messageId: 'msg-1', rating: 'invalid' })
      .expect(422);
  });

  it('synthesizes English and Tamil WAV audio via Piper', async () => {
    const app = buildAiApp();
    const enRes = await request(app)
      .post('/api/ai/speech/english')
      .send({ text: 'Hello from Naya.' })
      .buffer(true)
      .expect(200);
    expect(enRes.headers['content-type']).toContain('audio/wav');
    expect((enRes.body as Buffer).subarray(0, 4).toString('ascii')).toBe('RIFF');

    const taRes = await request(app)
      .post('/api/ai/speech/tamil')
      .send({ text: 'வணக்கம்' })
      .buffer(true)
      .expect(200);
    expect(taRes.headers['content-type']).toContain('audio/wav');
    expect((taRes.body as Buffer).subarray(0, 4).toString('ascii')).toBe('RIFF');
  });
});
