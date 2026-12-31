import { AsyncLocalStorage } from 'node:async_hooks';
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
  validateExternalDisposableEnv,
  verifyDatabaseIdentity,
  writeInstanceIdentityMarker,
  type PgIdentitySnapshot,
} from './pg-race-guard';

const prismaScope = new AsyncLocalStorage<PrismaClient>();
let defaultPrismaClient: PrismaClient | null = null;

function activePrisma(): PrismaClient {
  const scoped = prismaScope.getStore();
  if (scoped) return scoped;
  if (!defaultPrismaClient) {
    throw new Error('Disposable PostgreSQL PrismaClient is not initialized.');
  }
  return defaultPrismaClient;
}

const prismaProxy = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = activePrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

vi.mock('../src/config/prisma', () => ({ prisma: prismaProxy }));

// Block all external provider modules — never send SMS, WhatsApp, email, calls, or payments.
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
    providerOrderId: `order_syn_${input.bookingId}`,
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

import { sendBookingConfirmation } from '../src/services/mailer';
import { sendBookingNotifications } from '../src/services/messaging';
import { notifyDoctorOfNewBooking } from '../src/services/callReminders';
import { createPaymentOrder } from '../src/services/payments';

const BACKEND_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(BACKEND_ROOT, '..');
const WORKER_COUNT = 4;

type EmbeddedCluster = {
  initialise: () => Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  getPgClient: (database?: string, host?: string) => PgClient;
};

type RaceTelemetry = {
  deadlocks: number;
  serializationErrors: number;
  uniqueViolations: number;
  unexpectedStatuses: Array<{ scenario: string; iteration: number; status: number }>;
  iterationsByScenario: Record<string, number>;
  backendPids: number[];
  migrationsApplied: string[];
  constraintsVerified: string[];
  identity?: Omit<PgIdentitySnapshot, 'dataDirectory'> & { dataDirectoryKind: string };
};

const telemetry: RaceTelemetry = {
  deadlocks: 0,
  serializationErrors: 0,
  uniqueViolations: 0,
  unexpectedStatuses: [],
  iterationsByScenario: {},
  backendPids: [],
  migrationsApplied: [],
  constraintsVerified: [],
};

let originalFetch: typeof globalThis.fetch | null = null;
let embeddedCluster: EmbeddedCluster | null = null;
let ephemeralRunDir: string | null = null;
let ephemeralRunId: string | null = null;
let ephemeralRunToken: string | null = null;
let pgVerifier: PgClient | null = null;
let workerClients: PrismaClient[] = [];
let appInstance: express.Express | null = null;
let targetDatabaseName = '';
let targetPort = 0;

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

function nextWeekdaySlot(timezone: string, targetWeekdayLuxon: number, hour: number, minute = 0, weeksAhead = 1) {
  let dt = DateTime.now().setZone(timezone).plus({ days: 2 + (weeksAhead - 1) * 7 }).startOf('day');
  while (dt.weekday !== targetWeekdayLuxon) {
    dt = dt.plus({ days: 1 });
  }
  return dt.set({ hour, minute, second: 0, millisecond: 0 });
}

function buildApp(
  appointmentsRouter: express.Router,
  bookingRequestsRouter: express.Router,
  errorHandler: express.ErrorRequestHandler,
) {
  const server = express();
  server.use(express.json());
  server.use(cookieParser());
  server.use((req, _res, next) => {
    const userId = req.header('x-test-user-id');
    const role = req.header('x-test-role');
    if (userId && role) {
      req.user = {
        id: userId,
        role: role as 'PATIENT' | 'DOCTOR' | 'ADMIN',
        name: `Synthetic ${userId}`,
        email: `${userId}@synthetic.test`,
        emailVerified: true,
      };
    }
    next();
  });
  server.use('/api', bookingRequestsRouter);
  server.use('/api/appointments', appointmentsRouter);
  server.use(errorHandler);
  return server;
}

function runWithWorker<T>(workerIndex: number, fn: () => Promise<T>): Promise<T> {
  const client = workerClients[workerIndex % workerClients.length];
  return prismaScope.run(client, fn);
}

async function assertNoOverlappingActiveAppointments(doctorId: string) {
  const rows = await defaultPrismaClient!.appointment.findMany({
    where: {
      doctorId,
      OR: [
        { status: { in: ['CONFIRMED', 'IN_PROGRESS'] } },
        { status: 'PENDING_PAYMENT', holdExpiresAt: { gt: new Date() } },
      ],
    },
    select: { id: true, startAt: true, endAt: true, status: true },
    orderBy: { startAt: 'asc' },
  });
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < rows.length; j += 1) {
      const a = rows[i];
      const b = rows[j];
      const overlaps =
        a.startAt.getTime() < b.endAt.getTime() &&
        b.startAt.getTime() < a.endAt.getTime();
      expect(overlaps, `Overlapping active appointments for ${doctorId}: ${a.id} and ${b.id}`).toBe(false);
    }
  }
}

async function seedSyntheticFixtures() {
  const db = defaultPrismaClient!;
  const doctors = [
    { id: 'doc_race_1', userId: 'usr_doc_race_1', slug: 'dr-race-one', name: 'Dr. Race One', email: 'doc1@race.synthetic.test' },
    { id: 'doc_race_2', userId: 'usr_doc_race_2', slug: 'dr-race-two', name: 'Dr. Race Two', email: 'doc2@race.synthetic.test' },
  ];

  for (const d of doctors) {
    await db.user.upsert({
      where: { id: d.userId },
      create: {
        id: d.userId,
        email: d.email,
        passwordHash: 'synthetic-not-a-real-hash',
        name: d.name,
        role: 'DOCTOR',
        emailVerified: true,
      },
      update: {},
    });
    await db.doctorProfile.upsert({
      where: { id: d.id },
      create: {
        id: d.id,
        userId: d.userId,
        slug: d.slug,
        title: 'Consultant',
        gender: 'FEMALE',
        bio: 'Synthetic clinician for PostgreSQL concurrency verification.',
        approach: 'Synthetic',
        experienceYears: 8,
        languages: JSON.stringify(['English']),
        feePaise: 150000,
        onlineEnabled: true,
        inPersonEnabled: true,
        city: 'Chennai',
        timezone: 'Asia/Kolkata',
        verified: true,
        status: 'VERIFIED',
        isDemo: false,
      },
      update: {},
    });
    const availId = `avail_${d.id}_tue`;
    await db.doctorAvailability.upsert({
      where: { id: availId },
      create: {
        id: availId,
        doctorId: d.id,
        weekday: 2, // Tuesday (Luxon weekday 2 % 7 = 2)
        startMinute: 9 * 60,
        endMinute: 17 * 60,
        mode: 'ONLINE',
        slotMinutes: 30,
        active: true,
      },
      update: {},
    });
  }

  for (let i = 1; i <= 8; i += 1) {
    const userId = `usr_pat_race_${i}`;
    const patientId = `pat_race_${i}`;
    await db.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        email: `patient${i}@race.synthetic.test`,
        passwordHash: 'synthetic-not-a-real-hash',
        name: `Synthetic Patient ${i}`,
        role: 'PATIENT',
        emailVerified: true,
      },
      update: {},
    });
    await db.patientProfile.upsert({
      where: { id: patientId },
      create: {
        id: patientId,
        userId,
        phone: `+91900000000${i}`,
        ageConfirmed: true,
        preferredLanguage: 'en',
        communicationPreference: 'EMAIL',
      },
      update: {},
    });
  }
}

async function clearTransactionalTables() {
  // Runs ONLY after positive disposable DB identity verification in beforeAll.
  await pgVerifier!.query(`
    TRUNCATE TABLE
      "Notification",
      "AppointmentStatusHistory",
      "Payment",
      "Refund",
      "Consultation",
      "Appointment",
      "PatientActivity",
      "AuditLog"
    RESTART IDENTITY CASCADE
  `);
}

function recordErrorCode(code: string | undefined) {
  if (code === '40P01') telemetry.deadlocks += 1;
  if (code === '40001' || code === 'P2034') telemetry.serializationErrors += 1;
  if (code === '23505' || code === 'P2002') telemetry.uniqueViolations += 1;
}

describe('Real PostgreSQL booking & reschedule concurrency suite', () => {
  beforeAll(async () => {
    const appDatabaseUrl = process.env.DATABASE_URL;
    const localMeta = readLocalPostgresConfigMeta(REPO_ROOT);

    // Block all outbound HTTP traffic and external provider env vars before importing routes/env.
    applyOfflineProviderEnv(process.env);
    originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('EXTERNAL_FETCH_BLOCKED: Live network traffic is prohibited during PostgreSQL race tests.');
    }) as typeof globalThis.fetch;

    let disposableUrl = '';
    let expectedDataDir: string | undefined;

    if (process.env.NAYACURA_RACE_PG_URL) {
      // Explicit pre-provisioned disposable PostgreSQL mode — strict fail-closed verification.
      const ext = validateExternalDisposableEnv(process.env, {
        appDatabaseUrl,
        localConfigPort: localMeta.port,
        localConfigDatabase: localMeta.database,
      });
      disposableUrl = ext.url;
      targetDatabaseName = ext.expectedDatabase;
      targetPort = ext.target.port;
      ephemeralRunToken = ext.runToken;

      pgVerifier = new PgClient({ connectionString: disposableUrl });
      await pgVerifier.connect();
      const identity = await verifyDatabaseIdentity(pgVerifier, {
        database: targetDatabaseName,
        port: targetPort,
        runToken: ephemeralRunToken,
        requireIdentityTable: true,
      });
      telemetry.identity = {
        database: identity.database,
        user: identity.user,
        serverAddr: identity.serverAddr,
        serverPort: identity.serverPort,
        databaseOid: identity.databaseOid,
        serverVersion: identity.serverVersion,
        dataDirectoryKind: 'external-verified',
      };
    } else {
      // Ephemeral isolated embedded-postgres mode (uses already-installed local binary, zero downloads).
      const embeddedModulePath = resolve(BACKEND_ROOT, 'node_modules/embedded-postgres/dist/index.js');
      if (!existsSync(embeddedModulePath)) {
        throw new Error('BLOCKED: Local embedded-postgres binary is unavailable and no verified external disposable PostgreSQL URL was provided.');
      }

      const runId = randomBytes(4).toString('hex');
      const runToken = randomBytes(24).toString('hex');
      const dbUser = `race_${runId}`;
      const dbPassword = randomBytes(24).toString('hex');
      const dbName = `nayacura_race_${runId}`;
      const port = await getFreeLoopbackPort();

      const runDir = mkdtempSync(join(tmpdir(), RACE_DIR_PREFIX));
      const dataDir = join(runDir, 'data');
      mkdirSync(dataDir, { recursive: true });

      ephemeralRunDir = runDir;
      ephemeralRunId = runId;
      ephemeralRunToken = runToken;
      targetDatabaseName = dbName;
      targetPort = port;
      expectedDataDir = dataDir;

      writeInstanceIdentityMarker(runDir, {
        kind: 'nayacura-disposable-pg-race',
        runId,
        runToken,
        port,
        database: dbName,
        createdAt: new Date().toISOString(),
      });

      const candidateUrl = `postgresql://${dbUser}:${dbPassword}@127.0.0.1:${port}/${dbName}?schema=public`;
      validateDisposableTargetUrl(candidateUrl, {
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

      disposableUrl = candidateUrl;
      pgVerifier = new PgClient({ connectionString: disposableUrl });
      await pgVerifier.connect();

      // Verify cluster identity BEFORE stamping or migrating.
      await verifyDatabaseIdentity(pgVerifier, {
        database: targetDatabaseName,
        port: targetPort,
        runToken: ephemeralRunToken,
        expectedDataDir,
        requireIdentityTable: false,
      });

      await stampDatabaseIdentity(pgVerifier, targetDatabaseName, ephemeralRunToken);

      const identity = await verifyDatabaseIdentity(pgVerifier, {
        database: targetDatabaseName,
        port: targetPort,
        runToken: ephemeralRunToken,
        expectedDataDir,
        requireIdentityTable: true,
      });
      telemetry.identity = {
        database: identity.database,
        user: identity.user,
        serverAddr: identity.serverAddr,
        serverPort: identity.serverPort,
        databaseOid: identity.databaseOid,
        serverVersion: identity.serverVersion,
        dataDirectoryKind: 'ephemeral-tmpdir-verified',
      };
    }

    // Bind DATABASE_URL strictly to the positively verified disposable target.
    process.env.DATABASE_URL = disposableUrl;

    // Run actual PostgreSQL Prisma migrations.
    const prismaCli = resolve(BACKEND_ROOT, 'node_modules/prisma/build/index.js');
    try {
      execFileSync(
        process.execPath,
        [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/postgresql/schema.prisma'],
        {
          cwd: BACKEND_ROOT,
          env: {
            ...process.env,
            DATABASE_URL: disposableUrl,
          },
          stdio: 'pipe',
        },
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`Migration deploy failed on verified disposable DB: ${redactSecrets(msg)}`);
    }

    // Record applied migrations and verify required constraints/indexes exist.
    const migRows = await pgVerifier.query<{ migration_name: string }>(
      `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY migration_name ASC`,
    );
    telemetry.migrationsApplied = migRows.rows.map((r) => r.migration_name);

    const idxRows = await pgVerifier.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('Appointment', 'Payment') ORDER BY indexname ASC`,
    );
    telemetry.constraintsVerified = idxRows.rows.map((r) => r.indexname);

    // Create independent PrismaClient connections (separate pools -> distinct backend PIDs).
    defaultPrismaClient = new PrismaClient({ datasources: { db: { url: disposableUrl } } });
    await defaultPrismaClient.$connect();

    workerClients = [];
    for (let i = 0; i < WORKER_COUNT; i += 1) {
      const client = new PrismaClient({ datasources: { db: { url: disposableUrl } } });
      await client.$connect();
      const pidRow = await client.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid()::int AS pid`;
      telemetry.backendPids.push(Number(pidRow[0].pid));
      workerClients.push(client);
    }

    await seedSyntheticFixtures();

    // Dynamically import app routers AFTER env and DATABASE_URL are locked to disposable PG.
    const [{ appointmentsRouter }, { bookingRequestsRouter }, { errorHandler }] = await Promise.all([
      import('../src/routes/appointments'),
      import('../src/routes/bookingRequests'),
      import('../src/utils/http'),
    ]);
    appInstance = buildApp(appointmentsRouter, bookingRequestsRouter, errorHandler);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await clearTransactionalTables();
  });

  afterAll(async () => {
    if (originalFetch) {
      globalThis.fetch = originalFetch;
      originalFetch = null;
    }

    for (const client of workerClients) {
      await client.$disconnect().catch(() => undefined);
    }
    workerClients = [];

    if (defaultPrismaClient) {
      await defaultPrismaClient.$disconnect().catch(() => undefined);
      defaultPrismaClient = null;
    }

    if (pgVerifier) {
      await pgVerifier.end().catch(() => undefined);
      pgVerifier = null;
    }

    if (embeddedCluster) {
      await embeddedCluster.stop().catch(() => undefined);
      embeddedCluster = null;
    }

    if (ephemeralRunDir && ephemeralRunId && ephemeralRunToken) {
      safeRemoveRunDir(ephemeralRunDir, ephemeralRunId, ephemeralRunToken);
      ephemeralRunDir = null;
    }

    // Output non-secret summary evidence for verification logs.
    console.info('PG_RACE_SUMMARY', JSON.stringify(telemetry));
  });

  it('verifies disposable DB identity, migrations, unique constraint, and independent connections', () => {
    expect(telemetry.identity?.database).toMatch(/^nayacura_race_/);
    expect(telemetry.identity?.serverPort).toBe(targetPort);
    expect(telemetry.migrationsApplied.length).toBeGreaterThanOrEqual(3);
    expect(telemetry.constraintsVerified).toContain('Appointment_active_slot_unique');
    expect(telemetry.constraintsVerified).toContain('Appointment_bookingId_key');
    expect(telemetry.constraintsVerified).toContain('Payment_appointmentId_key');
    expect(new Set(telemetry.backendPids).size).toBe(WORKER_COUNT);
  });

  it('keeps public POST /api/booking-requests fail-closed with zero DB writes under concurrency', async () => {
    telemetry.iterationsByScenario.public_booking_fail_closed = 3;
    const slotIso = nextWeekdaySlot('Asia/Kolkata', 2, 10, 0, 1).toISO() as string;

    for (let iter = 0; iter < 3; iter += 1) {
      const responses = await Promise.all(
        [0, 1, 2, 3].map((idx) =>
          runWithWorker(idx, () =>
            request(appInstance!)
              .post('/api/booking-requests')
              .send({
                fullName: `Synthetic Public ${idx}`,
                email: `public${idx}@race.synthetic.test`,
                phone: `+91900001000${idx}`,
                doctorName: 'Dr. Race One',
                mode: 'ONLINE',
                startAt: slotIso,
                consent: true,
              }),
          ),
        ),
      );
      for (const res of responses) {
        expect(res.status).toBe(503);
        expect(res.body.code).toBe('BOOKING_SCHEDULE_UNAVAILABLE');
      }
      const counts = await pgVerifier!.query<{ pa: number; ap: number; py: number; nt: number }>(`
        SELECT
          (SELECT count(*)::int FROM "PatientActivity") AS pa,
          (SELECT count(*)::int FROM "Appointment") AS ap,
          (SELECT count(*)::int FROM "Payment") AS py,
          (SELECT count(*)::int FROM "Notification") AS nt
      `);
      expect(counts.rows[0]).toEqual({ pa: 0, ap: 0, py: 0, nt: 0 });
      expect(sendBookingConfirmation).not.toHaveBeenCalled();
      expect(sendBookingNotifications).not.toHaveBeenCalled();
      expect(notifyDoctorOfNewBooking).not.toHaveBeenCalled();
    }
  });

  it('enforces PostgreSQL partial unique index Appointment_active_slot_unique directly', async () => {
    telemetry.iterationsByScenario.raw_partial_unique_index = 1;
    const startAt = nextWeekdaySlot('Asia/Kolkata', 2, 10, 0, 1).toUTC().toJSDate();
    const endAt = new Date(startAt.getTime() + 30 * 60_000);

    const clientA = new PgClient({ connectionString: process.env.DATABASE_URL });
    const clientB = new PgClient({ connectionString: process.env.DATABASE_URL });
    await Promise.all([clientA.connect(), clientB.connect()]);
    try {
      const sql = `
        INSERT INTO "Appointment"
          (id, "bookingId", "patientId", "doctorId", mode, status, "startAt", "endAt", timezone, "feePaise", "taxPaise", "totalPaise", "updatedAt")
        VALUES ($1, $2, $3, 'doc_race_1', 'ONLINE', 'CONFIRMED', $4, $5, 'Asia/Kolkata', 150000, 27000, 177000, NOW())
      `;
      const results = await Promise.allSettled([
        clientA.query(sql, ['raw_a', 'NC-RAW-A', 'pat_race_1', startAt, endAt]),
        clientB.query(sql, ['raw_b', 'NC-RAW-B', 'pat_race_2', startAt, endAt]),
      ]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      const errCode = (rejected[0].reason as { code?: string })?.code;
      recordErrorCode(errCode);
      expect(errCode).toBe('23505');

      // Cancelling frees the slot for a new active booking.
      await pgVerifier!.query(`UPDATE "Appointment" SET status = 'CANCELLED', "cancelledAt" = NOW() WHERE "doctorId" = 'doc_race_1'`);
      await pgVerifier!.query(sql, ['raw_c', 'NC-RAW-C', 'pat_race_3', startAt, endAt]);
      const activeCount = await pgVerifier!.query<{ c: number }>(
        `SELECT count(*)::int AS c FROM "Appointment" WHERE "doctorId" = 'doc_race_1' AND status = 'CONFIRMED'`,
      );
      expect(activeCount.rows[0].c).toBe(1);
    } finally {
      await Promise.all([clientA.end(), clientB.end()]);
    }
  });

  it('allows exactly one winner for 4 simultaneous bookings on the same doctor and slot across 5 iterations', async () => {
    const iterations = 5;
    telemetry.iterationsByScenario.simultaneous_bookings = iterations;

    for (let iter = 0; iter < iterations; iter += 1) {
      await clearTransactionalTables();
      const slotIso = nextWeekdaySlot('Asia/Kolkata', 2, 10, 0, iter + 1).toISO() as string;

      const responses = await Promise.all(
        [1, 2, 3, 4].map((pNum, workerIdx) =>
          runWithWorker(workerIdx, () =>
            request(appInstance!)
              .post('/api/appointments')
              .set('x-test-user-id', `usr_pat_race_${pNum}`)
              .set('x-test-role', 'PATIENT')
              .send({
                doctorSlug: 'dr-race-one',
                mode: 'ONLINE',
                startAt: slotIso,
                fullName: `Synthetic Patient ${pNum}`,
                email: `patient${pNum}@race.synthetic.test`,
                phone: `+91900000000${pNum}`,
                ageConfirmed: true,
                communicationPreference: 'EMAIL',
                consent: true,
              }),
          ),
        ),
      );

      for (const res of responses) {
        if (![201, 409].includes(res.status)) {
          telemetry.unexpectedStatuses.push({ scenario: 'simultaneous_bookings', iteration: iter + 1, status: res.status });
        }
      }

      const winners = responses.filter((r) => r.status === 201);
      const conflicts = responses.filter((r) => r.status === 409);
      expect(winners).toHaveLength(1);
      expect(conflicts).toHaveLength(3);
      for (const loser of conflicts) {
        expect(loser.body.appointment).toBeUndefined();
      }

      const counts = await pgVerifier!.query<{ ap: number; py: number; sh: number }>(`
        SELECT
          (SELECT count(*)::int FROM "Appointment") AS ap,
          (SELECT count(*)::int FROM "Payment") AS py,
          (SELECT count(*)::int FROM "AppointmentStatusHistory") AS sh
      `);
      expect(counts.rows[0]).toEqual({ ap: 1, py: 1, sh: 1 });
      await assertNoOverlappingActiveAppointments('doc_race_1');
    }
  });

  it('prevents double-booking when two active appointments reschedule to the same target slot (atomic rollback)', async () => {
    const iterations = 5;
    telemetry.iterationsByScenario.simultaneous_reschedules = iterations;

    for (let iter = 0; iter < iterations; iter += 1) {
      await clearTransactionalTables();
      const targetStart = nextWeekdaySlot('Asia/Kolkata', 2, 12, 0, iter + 1);
      const targetIso = targetStart.toISO() as string;
      const startA = nextWeekdaySlot('Asia/Kolkata', 2, 9, 30, iter + 1).toUTC().toJSDate();
      const endA = new Date(startA.getTime() + 30 * 60_000);
      const startB = nextWeekdaySlot('Asia/Kolkata', 2, 10, 30, iter + 1).toUTC().toJSDate();
      const endB = new Date(startB.getTime() + 30 * 60_000);
      const holdB = new Date(Date.now() + 15 * 60_000);

      // Appointment A is CONFIRMED+DEMO_PAID; Appointment B is PENDING_PAYMENT with active hold.
      await defaultPrismaClient!.appointment.create({
        data: {
          id: `res_a_${iter}`,
          bookingId: `NC-RESA-${iter}`,
          patientId: 'pat_race_1',
          doctorId: 'doc_race_1',
          mode: 'ONLINE',
          status: 'CONFIRMED',
          startAt: startA,
          endAt: endA,
          timezone: 'Asia/Kolkata',
          feePaise: 150000,
          taxPaise: 27000,
          totalPaise: 177000,
          payment: {
            create: {
              amountPaise: 150000,
              taxPaise: 27000,
              totalPaise: 177000,
              status: 'DEMO_PAID',
              provider: 'DEMO',
              providerOrderId: `ord_resa_${iter}`,
            },
          },
        },
      });
      await defaultPrismaClient!.appointment.create({
        data: {
          id: `res_b_${iter}`,
          bookingId: `NC-RESB-${iter}`,
          patientId: 'pat_race_2',
          doctorId: 'doc_race_1',
          mode: 'ONLINE',
          status: 'PENDING_PAYMENT',
          startAt: startB,
          endAt: endB,
          holdExpiresAt: holdB,
          timezone: 'Asia/Kolkata',
          feePaise: 150000,
          taxPaise: 27000,
          totalPaise: 177000,
          payment: {
            create: {
              amountPaise: 150000,
              taxPaise: 27000,
              totalPaise: 177000,
              status: 'CREATED',
              provider: 'DEMO',
              providerOrderId: `ord_resb_${iter}`,
            },
          },
        },
      });

      const [resA, resB] = await Promise.all([
        runWithWorker(0, () =>
          request(appInstance!)
            .post(`/api/appointments/res_a_${iter}/reschedule`)
            .set('x-test-user-id', 'usr_pat_race_1')
            .set('x-test-role', 'PATIENT')
            .send({ startAt: targetIso }),
        ),
        runWithWorker(1, () =>
          request(appInstance!)
            .post(`/api/appointments/res_b_${iter}/reschedule`)
            .set('x-test-user-id', 'usr_pat_race_2')
            .set('x-test-role', 'PATIENT')
            .send({ startAt: targetIso }),
        ),
      ]);

      for (const res of [resA, resB]) {
        if (![200, 409].includes(res.status)) {
          telemetry.unexpectedStatuses.push({ scenario: 'simultaneous_reschedules', iteration: iter + 1, status: res.status });
        }
      }

      const statuses = [resA.status, resB.status].sort((x, y) => x - y);
      expect(statuses).toEqual([200, 409]);

      const persisted = await defaultPrismaClient!.appointment.findMany({
        include: { payment: true },
        orderBy: { id: 'asc' },
      });
      const targetMillis = targetStart.toUTC().toMillis();
      const atTarget = persisted.filter((r) => r.startAt.getTime() === targetMillis);
      expect(atTarget).toHaveLength(1);

      const rowA = persisted.find((r) => r.id === `res_a_${iter}`)!;
      const rowB = persisted.find((r) => r.id === `res_b_${iter}`)!;
      expect(rowA.status).toBe('CONFIRMED');
      expect(rowA.payment?.status).toBe('DEMO_PAID');
      expect(rowA.payment?.providerOrderId).toBe(`ord_resa_${iter}`);
      expect(rowB.status).toBe('PENDING_PAYMENT');
      expect(rowB.payment?.status).toBe('CREATED');
      expect(rowB.payment?.providerOrderId).toBe(`ord_resb_${iter}`);
      expect(rowB.holdExpiresAt).not.toBeNull();

      // Loser kept its exact original slot.
      if (resA.status === 409) {
        expect(rowA.startAt.getTime()).toBe(startA.getTime());
        expect(rowA.endAt.getTime()).toBe(endA.getTime());
      } else {
        expect(rowB.startAt.getTime()).toBe(startB.getTime());
        expect(rowB.endAt.getTime()).toBe(endB.getTime());
      }

      const notifCount = await pgVerifier!.query<{ c: number }>(`SELECT count(*)::int AS c FROM "Notification"`);
      expect(notifCount.rows[0].c).toBe(1);
      await assertNoOverlappingActiveAppointments('doc_race_1');
    }
  });

  it('prevents double-booking in booking vs reschedule race on the same doctor and slot', async () => {
    const iterations = 5;
    telemetry.iterationsByScenario.booking_vs_reschedule = iterations;

    for (let iter = 0; iter < iterations; iter += 1) {
      await clearTransactionalTables();
      const targetStart = nextWeekdaySlot('Asia/Kolkata', 2, 14, 0, iter + 1);
      const targetIso = targetStart.toISO() as string;
      const origStart = nextWeekdaySlot('Asia/Kolkata', 2, 11, 0, iter + 1).toUTC().toJSDate();
      const origEnd = new Date(origStart.getTime() + 30 * 60_000);

      await defaultPrismaClient!.appointment.create({
        data: {
          id: `bvr_orig_${iter}`,
          bookingId: `NC-BVR-${iter}`,
          patientId: 'pat_race_1',
          doctorId: 'doc_race_1',
          mode: 'ONLINE',
          status: 'CONFIRMED',
          startAt: origStart,
          endAt: origEnd,
          timezone: 'Asia/Kolkata',
          feePaise: 150000,
          taxPaise: 27000,
          totalPaise: 177000,
          payment: {
            create: {
              amountPaise: 150000,
              taxPaise: 27000,
              totalPaise: 177000,
              status: 'DEMO_PAID',
              provider: 'DEMO',
              providerOrderId: `ord_bvr_${iter}`,
            },
          },
        },
      });

      const [resBook, resReschedule] = await Promise.all([
        runWithWorker(0, () =>
          request(appInstance!)
            .post('/api/appointments')
            .set('x-test-user-id', 'usr_pat_race_2')
            .set('x-test-role', 'PATIENT')
            .send({
              doctorSlug: 'dr-race-one',
              mode: 'ONLINE',
              startAt: targetIso,
              fullName: 'Synthetic Patient 2',
              email: 'patient2@race.synthetic.test',
              phone: '+919000000002',
              ageConfirmed: true,
              communicationPreference: 'EMAIL',
              consent: true,
            }),
        ),
        runWithWorker(1, () =>
          request(appInstance!)
            .post(`/api/appointments/bvr_orig_${iter}/reschedule`)
            .set('x-test-user-id', 'usr_pat_race_1')
            .set('x-test-role', 'PATIENT')
            .send({ startAt: targetIso }),
        ),
      ]);

      const pair = [resBook.status, resReschedule.status];
      const bookWon = resBook.status === 201 && resReschedule.status === 409;
      const rescheduleWon = resBook.status === 409 && resReschedule.status === 200;
      if (!bookWon && !rescheduleWon) {
        telemetry.unexpectedStatuses.push(
          { scenario: 'booking_vs_reschedule_book', iteration: iter + 1, status: pair[0] },
          { scenario: 'booking_vs_reschedule_resched', iteration: iter + 1, status: pair[1] },
        );
      }
      expect(bookWon || rescheduleWon).toBe(true);

      const persisted = await defaultPrismaClient!.appointment.findMany({
        select: { id: true, startAt: true, status: true },
        orderBy: { id: 'asc' },
      });
      const targetMillis = targetStart.toUTC().toMillis();
      const atTarget = persisted.filter((r) => r.startAt.getTime() === targetMillis);
      expect(atTarget).toHaveLength(1);

      if (bookWon) {
        expect(persisted).toHaveLength(2);
        const orig = persisted.find((r) => r.id === `bvr_orig_${iter}`)!;
        expect(orig.startAt.getTime()).toBe(origStart.getTime());
        expect(orig.status).toBe('CONFIRMED');
      } else {
        // Booking lost cleanly: no partial Appointment or Payment row created.
        expect(persisted).toHaveLength(1);
        expect(persisted[0].id).toBe(`bvr_orig_${iter}`);
      }

      await assertNoOverlappingActiveAppointments('doc_race_1');
    }
  });

  it('allows independent controls concurrently (different slots same doctor, same slot different doctors)', async () => {
    const iterations = 3;
    telemetry.iterationsByScenario.independent_controls = iterations;

    for (let iter = 0; iter < iterations; iter += 1) {
      await clearTransactionalTables();
      const slot1 = nextWeekdaySlot('Asia/Kolkata', 2, 10, 0, iter + 1).toISO() as string;
      const slot2 = nextWeekdaySlot('Asia/Kolkata', 2, 10, 30, iter + 1).toISO() as string;

      const responses = await Promise.all([
        // Doctor 1, slot 1
        runWithWorker(0, () =>
          request(appInstance!)
            .post('/api/appointments')
            .set('x-test-user-id', 'usr_pat_race_1')
            .set('x-test-role', 'PATIENT')
            .send({
              doctorSlug: 'dr-race-one',
              mode: 'ONLINE',
              startAt: slot1,
              fullName: 'Synthetic Patient 1',
              email: 'patient1@race.synthetic.test',
              phone: '+919000000001',
              ageConfirmed: true,
              communicationPreference: 'EMAIL',
              consent: true,
            }),
        ),
        // Doctor 1, slot 2 (different slot, same doctor)
        runWithWorker(1, () =>
          request(appInstance!)
            .post('/api/appointments')
            .set('x-test-user-id', 'usr_pat_race_2')
            .set('x-test-role', 'PATIENT')
            .send({
              doctorSlug: 'dr-race-one',
              mode: 'ONLINE',
              startAt: slot2,
              fullName: 'Synthetic Patient 2',
              email: 'patient2@race.synthetic.test',
              phone: '+919000000002',
              ageConfirmed: true,
              communicationPreference: 'EMAIL',
              consent: true,
            }),
        ),
        // Doctor 2, slot 1 (same slot, different doctor)
        runWithWorker(2, () =>
          request(appInstance!)
            .post('/api/appointments')
            .set('x-test-user-id', 'usr_pat_race_3')
            .set('x-test-role', 'PATIENT')
            .send({
              doctorSlug: 'dr-race-two',
              mode: 'ONLINE',
              startAt: slot1,
              fullName: 'Synthetic Patient 3',
              email: 'patient3@race.synthetic.test',
              phone: '+919000000003',
              ageConfirmed: true,
              communicationPreference: 'EMAIL',
              consent: true,
            }),
        ),
      ]);

      expect(responses.map((r) => r.status)).toEqual([201, 201, 201]);
      const counts = await pgVerifier!.query<{ ap: number; py: number }>(`
        SELECT
          (SELECT count(*)::int FROM "Appointment") AS ap,
          (SELECT count(*)::int FROM "Payment") AS py
      `);
      expect(counts.rows[0]).toEqual({ ap: 3, py: 3 });
      await assertNoOverlappingActiveAppointments('doc_race_1');
      await assertNoOverlappingActiveAppointments('doc_race_2');
    }
  });
});
