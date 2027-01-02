import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../src/utils/logger';
import { blockSensitiveFiles } from '../src/middleware/sensitiveFiles';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('Secret-safe logging', () => {
  it('redacts nested API key fields and preserves ordinary diagnostic fields', () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const output = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    logger.info('provider.request', { status: 401, headers: { 'SGAI-APIKEY': 'synthetic-secret', api_key: 'synthetic-secret', apiKey: 'synthetic-secret', credential: 'synthetic-secret' } });
    const line = String(output.mock.calls[0][0]);
    expect(line).not.toContain('synthetic-secret');
    expect(JSON.parse(line).meta.status).toBe(401);
    expect(log).not.toHaveBeenCalled();
  });

  it('redacts configured credentials from provider error messages and stack traces', () => {
    vi.stubEnv('LLM_API_KEY', 'synthetic-custom-provider-key-123456');
    vi.stubEnv('SMTP_PASS', 'synthetic-mail-pass-123456');
    const output = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logger.error('Failed with synthetic-custom-provider-key-123456', {
      error: new Error('Provider rejected synthetic-custom-provider-key-123456 and synthetic-mail-pass-123456'),
    });
    const line = String(output.mock.calls[0][0]);
    expect(line).not.toContain('synthetic-custom-provider-key-123456');
    expect(line).not.toContain('synthetic-mail-pass-123456');
    expect(line).toContain('[redacted]');
  });

  it('redacts bearer/basic credentials, provider key patterns and URL passwords', () => {
    const output = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const key = `sk-proj-${'A'.repeat(32)}`;
    logger.warn('provider.failure', { error: `Bearer opaque-credential Basic dXNlcjpwYXNz ${key} https://user:password@example.com/api?api_key=arbitrary-key` });
    const line = String(output.mock.calls[0][0]);
    for (const value of ['opaque-credential', 'dXNlcjpwYXNz', key, 'user:password', 'arbitrary-key']) expect(line).not.toContain(value);
  });
});

describe('Sensitive files are blocked ahead of the SPA fallback', () => {
  function app() {
    const server = express();
    server.use(blockSensitiveFiles);
    server.get('*', (_req, res) => res.send('SPA fallback'));
    return server;
  }
  it.each(['/.env', '/backend/.env.production', '/.git/config', '/.aws/credentials', '/keys/server.pem', '/%2eenv'])('blocks %s', async pathname => {
    const result = await request(app()).get(pathname).expect(404);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.text).not.toContain('SPA fallback');
  });
  it.each(['/ai', '/assets/app.js', '/.well-known/security.txt'])('preserves public route %s', async pathname => {
    await request(app()).get(pathname).expect(200, 'SPA fallback');
  });
});
