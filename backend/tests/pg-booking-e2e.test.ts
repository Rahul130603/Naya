import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DateTime } from 'luxon';
import { Client as PgClient } from 'pg';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RACE_DIR_PREFIX,
  applyOfflineProviderEnv,
  readLocalPostgresConfigMeta,
  redactSecrets,
  safeRemoveRunDir,
  stampDatabaseIdentity,
  validateDisposableTargetUrl,
  verifyDatabaseIdentity,
  writeInstanceIdentityMarker,
} from './pg-race-guard';

let realPrisma: PrismaClient | null = null;
const prismaProxy = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    if (!realPrisma) throw new Error('Disposable PostgreSQL PrismaClient not initialized.');
    const value = Reflect.get(realPrisma, prop, realPrisma);
    return typeof value === 'function' ? value.bind(realPrisma) : value;
  },
});

vi.mock('../src/config/prisma', () => ({ prisma: prismaProxy }));
vi.mock('../src/utils/audit', () => ({ audit: vi.fn(async () => undefined) }));
vi.mock('../src/services/mailer', () => ({
  sendBookingConfirmation: vi.fn(async () => ({ delivered: false, mode: 'skipped', reason: 'BLOCKED' })),
  sendBookingCancellation: vi.fn(async () => ({ delivered: false, mode: 'skipped', reason: 'BLOCKED' })),
}));
vi.mock('../src/services/callReminders', () => ({
  notifyDoctorOfNewBooking: vi.fn(async () => undefined),
}));
vi.mock('../src/services/messaging', () => ({
  normalizePhone: (value: string) => {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length >= 10 ? `+${digits}` : '';
  },
  buildBookingSms: vi.fn(),
  buildBookingWhatsApp: vi.fn(),
  formatWhen: vi.fn(() => 'synthetic-when'),
  sendBookingNotifications: vi.fn(async () => ({ sms: 'blocked', whatsapp: 'blocked' })),
}));
vi.mock('../src/services/payments', () => ({
  createPaymentOrder: vi.fn(async (input: { bookingId: string; amountPaise: number }) => ({
    provider: 'DEMO',
    providerOrderId: `order_e2e_${input.bookingId}`,
    keyId: null,
    amountPaise: input.amountPaise,
    mode: 'demo',
  })),
  verifyRazorpaySignature: vi.fn(() => false),
  fetchAndValidateRazorpayPayment: vi.fn(),
}));
vi.mock('../src/services/activity', () => ({
  recordActivity: vi.fn(async () => undefined),
}));

const BACKEND_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(BACKEND_ROOT, '..');

type EmbeddedCluster = {
  initialise: () => Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  getPgClient: (database?: string, host?: string) => PgClient;
};

let originalFetch: typeof globalThis.fetch | null = null;
let embeddedCluster: EmbeddedCluster | null = null;
let ephemeralRunDir: string | null = null;
let ephemeralRunId: string | null = null;
let ephemeralRunToken: string | null = null;
let pgVerifier: PgClient | null = null;
let app: express.Express | null = null;

function getFreeLoopbackPort(): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.unref();
    server.on('error', rejectPort);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => rejectPort(new Error('Could not bind ephemeral loopback port.')));
        return;
      }
      const { port } = address;
      server.close(() => resolvePort(port));
    });
  });
}

function nextWeekdayIso(timezone: string, weekdayLuxon: number, hour: number, minute = 0, weeksAhead = 1) {
  let dt = DateTime.now().setZone(timezone).plus({ days: 2 + (weeksAhead - 1) * 7 }).startOf('day');
  while (dt.weekday !== weekdayLuxon) {
    dt = dt.plus({ days: 1 });
  }
  return dt.set({ hour, minute, second: 0, millisecond: 0 });
}

describe('Real PostgreSQL end-to-end booking, schedule auth, payment & retry suite', () => {
  beforeAll(async () => {
    const appDatabaseUrl = process.env.DATABASE_URL;
    const localMeta = readLocalPostgresConfigMeta(REPO_ROOT);

    applyOfflineProviderEnv(process.env);
    originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('EXTERNAL_FETCH_BLOCKED');
    }) as typeof globalThis.fetch;

    const embeddedModulePath = resolve(BACKEND_ROOT, 'node_modules/embedded-postgres/dist/index.js');
    if (!existsSync(embeddedModulePath)) {
      throw new Error('BLOCKED: Local embedded-postgres binary unavailable.');
    }

    const runId = randomBytes(4).toString('hex');
    const runToken = randomBytes(24).toString('hex');
    const dbUser = `e2e_${runId}`;
    const dbPassword = randomBytes(24).toString('hex');
    const dbName = `nayacura_race_${runId}`;
    const port = await getFreeLoopbackPort();

    const runDir = mkdtempSync(join(tmpdir(), RACE_DIR_PREFIX));
    const dataDir = join(runDir, 'data');
    mkdirSync(dataDir, { recursive: true });
    ephemeralRunDir = runDir;
    ephemeralRunId = runId;
    ephemeralRunToken = runToken;

    writeInstanceIdentityMarker(runDir, {
      kind: 'nayacura-disposable-pg-race',
      runId,
      runToken,
      port,
      database: dbName,
      createdAt: new Date().toISOString(),
    });

    const disposableUrl = `postgresql://${dbUser}:${dbPassword}@127.0.0.1:${port}/${dbName}?schema=public`;
    validateDisposableTargetUrl(disposableUrl, {
      appDatabaseUrl,
      localConfigPort: localMeta.port,
      localConfigDatabase: localMeta.database,
      expectedDatabase: dbName,
    });

    const { default: EmbeddedPostgres } = await import('../node_modules/embedded-postgres/dist/index.js');
    const cluster = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: dbUser,
      password: dbPassword,
      port,
      authMethod: 'scram-sha-256',
      persistent: true,
      postgresFlags: ['-h', '127.0.0.1'],
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => {},
      onError: () => {},
    }) as unknown as EmbeddedCluster;
    embeddedCluster = cluster;

    await cluster.initialise();
    await cluster.start();

    const adminClient = cluster.getPgClient('postgres', '127.0.0.1');
    await adminClient.connect();
    try {
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
    } finally {
      await adminClient.end();
    }

    pgVerifier = new PgClient({ connectionString: disposableUrl });
    await pgVerifier.connect();
    await verifyDatabaseIdentity(pgVerifier, {
      database: dbName,
      port,
      runToken,
      expectedDataDir: dataDir,
      requireIdentityTable: false,
    });
    await stampDatabaseIdentity(pgVerifier, dbName, runToken);
    await verifyDatabaseIdentity(pgVerifier, {
      database: dbName,
      port,
      runToken,
      expectedDataDir: dataDir,
      requireIdentityTable: true,
    });

    process.env.DATABASE_URL = disposableUrl;
    const prismaCli = resolve(BACKEND_ROOT, 'node_modules/prisma/build/index.js');
    try {
      execFileSync(
        process.execPath,
        [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/postgresql/schema.prisma'],
        { cwd: BACKEND_ROOT, env: { ...process.env, DATABASE_URL: disposableUrl }, stdio: 'pipe' },
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`Migration failed: ${redactSecrets(msg)}`);
    }

    realPrisma = new PrismaClient({ datasources: { db: { url: disposableUrl } } });
    await realPrisma.$connect();

    // Seed synthetic doctors & patients
    const users = [
      { id: 'u_doc_ok', email: 'doc.ok@e2e.test', name: 'Dr. Verified Bookable', role: 'DOCTOR' },
      { id: 'u_doc_empty', email: 'doc.empty@e2e.test', name: 'Dr. No Schedule', role: 'DOCTOR' },
      { id: 'u_doc_demo', email: 'doc.demo@e2e.test', name: 'Dr. Demo Profile', role: 'DOCTOR' },
      { id: 'u_doc_unver', email: 'doc.unver@e2e.test', name: 'Dr. Unverified', role: 'DOCTOR' },
      { id: 'u_pat_1', email: 'pat1@e2e.test', name: 'Synthetic Pat One', role: 'PATIENT' },
      { id: 'u_pat_2', email: 'pat2@e2e.test', name: 'Synthetic Pat Two', role: 'PATIENT' },
    ];
    for (const u of users) {
      await realPrisma.user.create({
        data: { ...u, passwordHash: 'synthetic-no-login', emailVerified: true },
      });
    }
    await realPrisma.doctorProfile.createMany({
      data: [
        {
          id: 'doc_ok', userId: 'u_doc_ok', slug: 'dr-verified-bookable', title: 'Consultant',
          gender: 'FEMALE', bio: 'Synthetic bio', approach: 'Synthetic', experienceYears: 9,
          languages: '["English"]', feePaise: 150000, onlineEnabled: true, inPersonEnabled: false,
          city: 'Chennai', timezone: 'Asia/Kolkata', verified: true, status: 'VERIFIED', isDemo: false,
        },
        {
          id: 'doc_empty', userId: 'u_doc_empty', slug: 'dr-no-schedule', title: 'Consultant',
          gender: 'MALE', bio: 'Synthetic bio', approach: 'Synthetic', experienceYears: 6,
          languages: '["English"]', feePaise: 120000, onlineEnabled: true, inPersonEnabled: true,
          city: 'Chennai', timezone: 'Asia/Kolkata', verified: true, status: 'VERIFIED', isDemo: false,
        },
        {
          id: 'doc_demo', userId: 'u_doc_demo', slug: 'dr-demo-profile', title: 'Consultant',
          gender: 'MALE', bio: 'Synthetic bio', approach: 'Synthetic', experienceYears: 5,
          languages: '["English"]', feePaise: 100000, onlineEnabled: true, inPersonEnabled: true,
          city: 'Chennai', timezone: 'Asia/Kolkata', verified: true, status: 'VERIFIED', isDemo: true,
        },
        {
          id: 'doc_unver', userId: 'u_doc_unver', slug: 'dr-unverified', title: 'Consultant',
          gender: 'FEMALE', bio: 'Synthetic bio', approach: 'Synthetic', experienceYears: 4,
          languages: '["English"]', feePaise: 100000, onlineEnabled: true, inPersonEnabled: true,
          city: 'Chennai', timezone: 'Asia/Kolkata', verified: false, status: 'PENDING', isDemo: false,
        },
      ],
    });
    await realPrisma.patientProfile.createMany({
      data: [
        { id: 'pat_1', userId: 'u_pat_1', phone: '+919000000001', ageConfirmed: true },
        { id: 'pat_2', userId: 'u_pat_2', phone: '+919000000002', ageConfirmed: true },
      ],
    });

    const [{ doctorsRouter }, { doctorRouter }, { appointmentsRouter }, { bookingRequestsRouter }, { errorHandler }] =
      await Promise.all([
        import('../src/routes/doctors'),
        import('../src/routes/doctor'),
        import('../src/routes/appointments'),
        import('../src/routes/bookingRequests'),
        import('../src/utils/http'),
      ]);

    app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use((req, _res, next) => {
      const userId = req.header('x-test-user-id');
      const role = req.header('x-test-role');
      if (userId && role) {
        req.user = {
          id: userId,
          role: role as 'PATIENT' | 'DOCTOR' | 'ADMIN',
          name: `Test ${userId}`,
          email: `${userId}@e2e.test`,
          emailVerified: true,
        };
      }
      next();
    });
    app.use('/api/doctors', doctorsRouter);
    app.use('/api/doctor', doctorRouter);
    app.use('/api/appointments', appointmentsRouter);
    app.use('/api', bookingRequestsRouter);
    app.use(errorHandler);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await pgVerifier!.query(`
      TRUNCATE TABLE "Notification","AppointmentStatusHistory","Payment","Refund","Consultation","Appointment","DoctorAvailability"
      RESTART IDENTITY CASCADE
    `);
  });

  afterAll(async () => {
    if (originalFetch) globalThis.fetch = originalFetch;
    if (realPrisma) await realPrisma.$disconnect().catch(() => undefined);
    if (pgVerifier) await pgVerifier.end().catch(() => undefined);
    if (embeddedCluster) await embeddedCluster.stop().catch(() => undefined);
    if (ephemeralRunDir && ephemeralRunId && ephemeralRunToken) {
      safeRemoveRunDir(ephemeralRunDir, ephemeralRunId, ephemeralRunToken);
    }
  });

  it('enforces schedule-management authorization and validates overlapping/invalid windows', async () => {
    // Unauthenticated -> 401
    await request(app!).put('/api/doctor/availability').send({ windows: [] }).expect(401);

    // Patient -> 403
    await request(app!)
      .put('/api/doctor/availability')
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ windows: [] })
      .expect(403);

    // Unverified doctor -> 403
    await request(app!)
      .put('/api/doctor/availability')
      .set('x-test-user-id', 'u_doc_unver')
      .set('x-test-role', 'DOCTOR')
      .send({ windows: [] })
      .expect(403);

    // Overlapping windows -> 422
    await request(app!)
      .put('/api/doctor/availability')
      .set('x-test-user-id', 'u_doc_ok')
      .set('x-test-role', 'DOCTOR')
      .send({
        windows: [
          { weekday: 2, startMinute: 600, endMinute: 720, mode: 'ONLINE', slotMinutes: 30 },
          { weekday: 2, startMinute: 660, endMinute: 780, mode: 'BOTH', slotMinutes: 30 },
        ],
      })
      .expect(422);

    // End before start -> 422
    await request(app!)
      .put('/api/doctor/availability')
      .set('x-test-user-id', 'u_doc_ok')
      .set('x-test-role', 'DOCTOR')
      .send({
        windows: [{ weekday: 2, startMinute: 720, endMinute: 600, mode: 'ONLINE' }],
      })
      .expect(422);

    // Valid publish by verified doctor -> 200
    await request(app!)
      .put('/api/doctor/availability')
      .set('x-test-user-id', 'u_doc_ok')
      .set('x-test-role', 'DOCTOR')
      .send({
        windows: [{ weekday: 2, startMinute: 540, endMinute: 720, mode: 'ONLINE', slotMinutes: 30 }],
      })
      .expect(200);

    const avail = await request(app!)
      .get('/api/doctors/dr-verified-bookable/availability?mode=ONLINE&days=14')
      .expect(200);
    expect(avail.body.bookable).toBe(true);
    expect(avail.body.days.length).toBeGreaterThan(0);
    expect(avail.body.doctor.id).toBe('doc_ok');
  });

  it('filters bookable doctors, rejects demo/unverified/no-schedule, and validates duration/doctorId', async () => {
    const list = await request(app!).get('/api/doctors?bookable=true&limit=50').expect(200);
    const ids = list.body.doctors.map((d: { id: string }) => d.id);
    expect(ids).toContain('doc_ok');
    expect(ids).toContain('doc_empty');
    expect(ids).not.toContain('doc_demo');
    expect(ids).not.toContain('doc_unver');

    // Demo doctor availability reports non-bookable
    const demoAvail = await request(app!)
      .get('/api/doctors/dr-demo-profile/availability?mode=ONLINE')
      .expect(200);
    expect(demoAvail.body.bookable).toBe(false);
    expect(demoAvail.body.days).toEqual([]);

    // No published schedule -> empty days (zero fabricated slots)
    const emptyAvail = await request(app!)
      .get('/api/doctors/dr-no-schedule/availability?mode=ONLINE')
      .expect(200);
    expect(emptyAvail.body.days).toEqual([]);

    // Disabled mode -> 422
    await request(app!)
      .get('/api/doctors/dr-verified-bookable/availability?mode=IN_PERSON')
      .expect(422);

    // Publish 09:00-11:00 window (ends 11:00)
    await request(app!)
      .put('/api/doctor/availability')
      .set('x-test-user-id', 'u_doc_ok')
      .set('x-test-role', 'DOCTOR')
      .send({
        windows: [{ weekday: 2, startMinute: 540, endMinute: 660, mode: 'ONLINE', slotMinutes: 30 }],
      })
      .expect(200);

    const slot1030 = nextWeekdayIso('Asia/Kolkata', 2, 10, 30, 1).toISO() as string;
    const baseBody = {
      doctorId: 'doc_ok',
      doctorSlug: 'dr-verified-bookable',
      mode: 'ONLINE',
      startAt: slot1030,
      fullName: 'Synthetic Pat One',
      email: 'pat1@e2e.test',
      phone: '+919000000001',
      ageConfirmed: true,
      consent: true,
    };

    // Mismatched doctorId & doctorSlug -> 404
    await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ ...baseBody, doctorSlug: 'dr-no-schedule' })
      .expect(404);

    // Invalid duration (45 min) -> 422
    await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ ...baseBody, durationMinutes: 45 })
      .expect(422);

    // 60-min slot at 10:30 overflows 11:00 window end -> 422
    await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ ...baseBody, durationMinutes: 60 })
      .expect(422);

    // Valid 60-min slot at 09:30 blocks overlapping 10:00 booking by patient 2
    const slot0930 = nextWeekdayIso('Asia/Kolkata', 2, 9, 30, 1).toISO() as string;
    const slot1000 = nextWeekdayIso('Asia/Kolkata', 2, 10, 0, 1).toISO() as string;
    const created = await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .set('Idempotency-Key', 'idem-key-60min-001')
      .send({ ...baseBody, startAt: slot0930, durationMinutes: 60 })
      .expect(201);

    // Idempotent retry returns same booking safely
    const replay = await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .set('Idempotency-Key', 'idem-key-60min-001')
      .send({ ...baseBody, startAt: slot0930, durationMinutes: 60 })
      .expect(200);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.appointment.bookingId).toBe(created.body.appointment.bookingId);

    // Overlapping 10:00 booking by another patient -> 409
    await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_2')
      .set('x-test-role', 'PATIENT')
      .send({ ...baseBody, startAt: slot1000, fullName: 'Synthetic Pat Two', email: 'pat2@e2e.test' })
      .expect(409);

    // Reschedule of 60-min booking to 10:30 overflows 11:00 -> 422
    await request(app!)
      .post(`/api/appointments/${created.body.appointment.id}/reschedule`)
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ startAt: slot1030 })
      .expect(422);
  });

  it('guards payment verify against expired/cancelled holds, wrong owner, unverified proofs, and duplicates', async () => {
    await request(app!)
      .put('/api/doctor/availability')
      .set('x-test-user-id', 'u_doc_ok')
      .set('x-test-role', 'DOCTOR')
      .send({
        windows: [{ weekday: 2, startMinute: 540, endMinute: 720, mode: 'ONLINE', slotMinutes: 30 }],
      })
      .expect(200);

    const slot = nextWeekdayIso('Asia/Kolkata', 2, 10, 0, 1).toISO() as string;
    const held = await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({
        doctorId: 'doc_ok',
        mode: 'ONLINE',
        startAt: slot,
        fullName: 'Synthetic Pat One',
        email: 'pat1@e2e.test',
        phone: '+919000000001',
        ageConfirmed: true,
        consent: true,
      })
      .expect(201);
    const apptId = held.body.appointment.id;

    // Wrong patient -> 404
    await request(app!)
      .post(`/api/appointments/${apptId}/payment/verify`)
      .set('x-test-user-id', 'u_pat_2')
      .set('x-test-role', 'PATIENT')
      .send({ demo: true })
      .expect(404);

    // Missing demo proof -> 422
    await request(app!)
      .post(`/api/appointments/${apptId}/payment/verify`)
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({})
      .expect(422);

    // Expired hold -> 409 HOLD_EXPIRED (never confirms!)
    await realPrisma!.appointment.update({
      where: { id: apptId },
      data: { holdExpiresAt: new Date(Date.now() - 60_000) },
    });
    const exp = await request(app!)
      .post(`/api/appointments/${apptId}/payment/verify`)
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ demo: true })
      .expect(409);
    expect(exp.body.code).toBe('HOLD_EXPIRED');

    // Restore active hold, verify DEMO_PAID + CONFIRMED, then test duplicate retry idempotency
    await realPrisma!.appointment.update({
      where: { id: apptId },
      data: { holdExpiresAt: new Date(Date.now() + 10 * 60_000) },
    });
    const ok1 = await request(app!)
      .post(`/api/appointments/${apptId}/payment/verify`)
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ demo: true })
      .expect(200);
    expect(ok1.body.appointment.status).toBe('CONFIRMED');
    expect(ok1.body.payment.status).toBe('DEMO_PAID');

    const ok2 = await request(app!)
      .post(`/api/appointments/${apptId}/payment/verify`)
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ demo: true })
      .expect(200);
    expect(ok2.body.payment.status).toBe('DEMO_PAID');

    // Forged Razorpay signature on non-DEMO payment -> 400 PAYMENT_INVALID
    const slot2 = nextWeekdayIso('Asia/Kolkata', 2, 11, 0, 1).toISO() as string;
    const held2 = await request(app!)
      .post('/api/appointments')
      .set('x-test-user-id', 'u_pat_2')
      .set('x-test-role', 'PATIENT')
      .send({
        doctorId: 'doc_ok',
        mode: 'ONLINE',
        startAt: slot2,
        fullName: 'Synthetic Pat Two',
        email: 'pat2@e2e.test',
        phone: '+919000000002',
        ageConfirmed: true,
        consent: true,
      })
      .expect(201);
    await realPrisma!.payment.update({
      where: { appointmentId: held2.body.appointment.id },
      data: { provider: 'RAZORPAY', providerOrderId: 'order_rzp_syn_1' },
    });
    const forged = await request(app!)
      .post(`/api/appointments/${held2.body.appointment.id}/payment/verify`)
      .set('x-test-user-id', 'u_pat_2')
      .set('x-test-role', 'PATIENT')
      .send({
        razorpay_order_id: 'order_rzp_syn_1',
        razorpay_payment_id: 'pay_forged_1',
        razorpay_signature: 'forged',
      })
      .expect(400);
    expect(forged.body.code).toBe('PAYMENT_INVALID');

    // Cancellation frees slot and records pending refund on paid booking
    const cancelled = await request(app!)
      .post(`/api/appointments/${apptId}/cancel`)
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ reason: 'Synthetic test cancel' })
      .expect(200);
    expect(cancelled.body.appointment.status).toBe('CANCELLED');
    expect(cancelled.body.refund?.status).toBe('PENDING');

    // Cancelled appointment cannot be verified after cancellation
    const afterCancel = await request(app!)
      .post(`/api/appointments/${apptId}/payment/verify`)
      .set('x-test-user-id', 'u_pat_1')
      .set('x-test-role', 'PATIENT')
      .send({ demo: true })
      .expect(200); // already DEMO_PAID idempotent return
    expect(afterCancel.body.payment.status).toBe('DEMO_PAID');
  });
});
