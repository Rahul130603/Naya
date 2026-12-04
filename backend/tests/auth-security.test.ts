import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { performance } from 'node:perf_hooks';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type UserRecord = {
  id: string;
  email: string;
  name: string;
  role: string;
  passwordHash: string;
  deletedAt: Date | null;
  doctor?: { verified: boolean; status: string } | null;
};

const {
  userStore,
  platformSettingStore,
  resetTokens,
  sendPasswordResetMock,
} = vi.hoisted(() => ({
  userStore: new Map<string, UserRecord>(),
  platformSettingStore: new Map<string, string>(),
  resetTokens: [] as Array<Record<string, unknown>>,
  sendPasswordResetMock: vi.fn(
    async () =>
      new Promise<{ delivered: boolean; mode: 'smtp' }>((resolve) => {
        setTimeout(() => resolve({ delivered: true, mode: 'smtp' }), 550);
      }),
  ),
}));

vi.mock('../src/config/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
        if (where.email) return userStore.get(where.email) ?? null;
        if (where.id) {
          return [...userStore.values()].find((user) => user.id === where.id) ?? null;
        }
        return null;
      }),
      update: vi.fn(async () => ({})),
    },
    passwordResetToken: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        resetTokens.push(data);
        return data;
      }),
    },
    platformSetting: {
      findMany: vi.fn(async ({ where }: { where: { key: { startsWith: string } } }) => {
        const prefix = where.key.startsWith;
        return [...platformSettingStore.entries()]
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, value]) => ({ key, value, updatedAt: new Date() }));
      }),
      findUnique: vi.fn(async ({ where }: { where: { key: string } }) => {
        const value = platformSettingStore.get(where.key);
        return value !== undefined ? { key: where.key, value, updatedAt: new Date() } : null;
      }),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { key: string };
          create: { key: string; value: string };
          update: { value: string };
        }) => {
          const nextValue = platformSettingStore.has(where.key) ? update.value : create.value;
          platformSettingStore.set(where.key, nextValue);
          return { key: where.key, value: nextValue, updatedAt: new Date() };
        },
      ),
      update: vi.fn(async ({ where, data }: { where: { key: string }; data: { value: string } }) => {
        platformSettingStore.set(where.key, data.value);
        return { key: where.key, value: data.value, updatedAt: new Date() };
      }),
    },
  },
}));

vi.mock('../src/utils/audit', () => ({
  audit: vi.fn(async () => undefined),
}));

vi.mock('../src/services/mailer', () => ({
  sendPasswordReset: sendPasswordResetMock,
  sendDoctorApplicationReceived: vi.fn(async () => ({ delivered: false })),
  sendPatientWelcomeEmail: vi.fn(async () => ({ delivered: false })),
  sendVerificationEmail: vi.fn(async () => ({ delivered: false })),
}));

import { authRouter } from '../src/routes/auth';
import { doctorRegistryRouter } from '../src/routes/doctorRegistry';
import { hashPassword } from '../src/services/passwords';
import { errorHandler } from '../src/utils/http';

function buildAuthApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', authRouter);
  app.use('/api', doctorRegistryRouter);
  app.use(errorHandler);
  return app;
}

describe('Auth enumeration and timing-attack protections', () => {
  beforeEach(() => {
    userStore.clear();
    platformSettingStore.clear();
    resetTokens.length = 0;
    sendPasswordResetMock.mockClear();
  });

  it('returns identical error and constant-time floor on /api/auth/login for missing vs wrong-password users', async () => {
    const app = buildAuthApp();
    const passwordHash = await hashPassword('CorrectPass@2026');
    userStore.set('existing@nayacura.test', {
      id: 'user-1',
      email: 'existing@nayacura.test',
      name: 'Existing User',
      role: 'PATIENT',
      passwordHash,
      deletedAt: null,
    });
    userStore.set('deleted@nayacura.test', {
      id: 'user-2',
      email: 'deleted@nayacura.test',
      name: 'Deleted User',
      role: 'PATIENT',
      passwordHash,
      deletedAt: new Date(),
    });

    const t1Start = performance.now();
    const missingRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@nayacura.test', password: 'WrongPassword@1' })
      .expect(401);
    const missingElapsed = performance.now() - t1Start;

    const t2Start = performance.now();
    const wrongPwRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'existing@nayacura.test', password: 'WrongPassword@1' })
      .expect(401);
    const wrongPwElapsed = performance.now() - t2Start;

    const t3Start = performance.now();
    const deletedRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'deleted@nayacura.test', password: 'CorrectPass@2026' })
      .expect(401);
    const deletedElapsed = performance.now() - t3Start;

    expect(missingRes.body).toEqual(wrongPwRes.body);
    expect(deletedRes.body).toEqual(wrongPwRes.body);
    expect(wrongPwRes.body.message).toBe('Email or password is incorrect.');
    expect(missingElapsed).toBeGreaterThanOrEqual(270);
    expect(wrongPwElapsed).toBeGreaterThanOrEqual(270);
    expect(deletedElapsed).toBeGreaterThanOrEqual(270);
  });

  it('dispatches /api/auth/forgot-password email asynchronously with uniform response and timing', async () => {
    const app = buildAuthApp();
    userStore.set('reset.user@nayacura.test', {
      id: 'user-reset',
      email: 'reset.user@nayacura.test',
      name: 'Reset User',
      role: 'PATIENT',
      passwordHash: await hashPassword('CorrectPass@2026'),
      deletedAt: null,
    });

    const t1Start = performance.now();
    const existingRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'reset.user@nayacura.test' })
      .expect(200);
    const existingElapsed = performance.now() - t1Start;

    const t2Start = performance.now();
    const missingRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'missing.user@nayacura.test' })
      .expect(200);
    const missingElapsed = performance.now() - t2Start;

    expect(existingRes.body).toEqual(missingRes.body);
    expect(sendPasswordResetMock).toHaveBeenCalledTimes(1);
    expect(resetTokens).toHaveLength(1);
    expect(existingElapsed).toBeGreaterThanOrEqual(270);
    expect(existingElapsed).toBeLessThan(520);
    expect(missingElapsed).toBeGreaterThanOrEqual(270);
  });

  it('hashes doctor-registry credentials, returns generic 401 for all failures, and upgrades legacy accounts', async () => {
    const app = buildAuthApp();

    await request(app)
      .post('/api/doctor-registry/accounts')
      .send({
        id: 'NC-DOC-SEC1',
        name: 'Dr. Security Test',
        email: 'doc.sec@clinic.test',
        password: 'TempPass@123',
      })
      .expect(201);

    const storedRaw = platformSettingStore.get('doctor-registry:acc:NC-DOC-SEC1');
    expect(storedRaw).toBeTruthy();
    const stored = JSON.parse(storedRaw!);
    expect(stored.password).toBeUndefined();
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);

    platformSettingStore.set(
      'doctor-registry:app:DOC-REQ-PEND',
      JSON.stringify({ id: 'DOC-REQ-PEND', email: 'pending@clinic.test', status: 'pending' }),
    );
    platformSettingStore.set(
      'doctor-registry:acc:NC-DOC-LEGACY',
      JSON.stringify({
        id: 'NC-DOC-LEGACY',
        name: 'Dr. Legacy',
        email: 'legacy@clinic.test',
        password: 'LegacyPassword1',
        role: 'doctor',
        approvedAt: new Date().toISOString(),
      }),
    );

    const tWrongStart = performance.now();
    const wrongPw = await request(app)
      .post('/api/doctor-registry/login')
      .send({ identifier: 'doc.sec@clinic.test', password: 'WrongPassword1' })
      .expect(401);
    const wrongElapsed = performance.now() - tWrongStart;

    const tMissingStart = performance.now();
    const missing = await request(app)
      .post('/api/doctor-registry/login')
      .send({ identifier: 'unknown@clinic.test', password: 'WrongPassword1' })
      .expect(401);
    const missingElapsed = performance.now() - tMissingStart;

    const pending = await request(app)
      .post('/api/doctor-registry/login')
      .send({ identifier: 'pending@clinic.test', password: 'WrongPassword1' })
      .expect(401);

    expect(wrongPw.body).toEqual({
      status: 'invalid_credentials',
      message: 'Email or password is incorrect.',
    });
    expect(missing.body).toEqual(wrongPw.body);
    expect(pending.body).toEqual(wrongPw.body);
    expect(wrongElapsed).toBeGreaterThanOrEqual(270);
    expect(missingElapsed).toBeGreaterThanOrEqual(270);

    const legacyOk = await request(app)
      .post('/api/doctor-registry/login')
      .send({ identifier: 'legacy@clinic.test', password: 'LegacyPassword1' })
      .expect(200);
    expect(legacyOk.body.status).toBe('ok');

    const upgraded = JSON.parse(platformSettingStore.get('doctor-registry:acc:NC-DOC-LEGACY')!);
    expect(upgraded.password).toBeUndefined();
    expect(upgraded.passwordHash).toMatch(/^\$argon2id\$/);

    await request(app)
      .post('/api/doctor-registry/change-password')
      .send({
        id: 'NC-DOC-SEC1',
        email: 'doc.sec@clinic.test',
        currentPassword: 'TempPass@123',
        newPassword: 'NewStrongPass@456',
      })
      .expect(200);

    await request(app)
      .post('/api/doctor-registry/login')
      .send({ identifier: 'doc.sec@clinic.test', password: 'TempPass@123' })
      .expect(401);

    const updatedLogin = await request(app)
      .post('/api/doctor-registry/login')
      .send({ identifier: 'doc.sec@clinic.test', password: 'NewStrongPass@456' })
      .expect(200);
    expect(updatedLogin.body.status).toBe('ok');
  });
});
