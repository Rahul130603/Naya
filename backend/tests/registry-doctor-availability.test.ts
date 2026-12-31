import express from 'express';
import request from 'supertest';
import { DateTime } from 'luxon';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/config/prisma', () => ({ prisma: {
  platformSetting: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  user: { findUnique: vi.fn(), upsert: vi.fn() },
  doctorProfile: { findUnique: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
  doctorAvailability: { deleteMany: vi.fn(), createMany: vi.fn() },
  appointment: { findMany: vi.fn() },
  $transaction: vi.fn(),
} }));
vi.mock('../src/utils/audit', () => ({ audit: vi.fn(async () => undefined) }));
vi.mock('../src/services/authService', () => ({ createSession: vi.fn(async () => undefined) }));

import { prisma } from '../src/config/prisma';
import { hashPassword } from '../src/services/passwords';
import { doctorRegistryRouter } from '../src/routes/doctorRegistry';
import { doctorRouter } from '../src/routes/doctor';
import { doctorsRouter } from '../src/routes/doctors';
import { errorHandler } from '../src/utils/http';

beforeEach(() => vi.resetAllMocks());

it('a newly approved registry doctor can publish slots and appear in the bookable directory', async () => {
  const password = 'Synthetic-test-password-123!';
  const account = {
    id: 'NC-DOC-SYNTHETIC', name: 'Synthetic Clinician',
    email: 'clinician@example.invalid', approvedAt: new Date().toISOString(),
    passwordHash: await hashPassword(password), languages: 'Tamil, English',
    specialty: 'Psychosexual Therapy', city: 'Chennai',
  };
  const doctor: any = {
    id: 'profile-synthetic', userId: 'user-synthetic', slug: 'registry-nc-doc-synthetic',
    verified: true, status: 'VERIFIED', isDemo: false, timezone: 'Asia/Kolkata',
    onlineEnabled: true, inPersonEnabled: false, feePaise: 59900,
    user: { name: account.name, email: account.email },
    availabilities: [], specializations: [], clinics: [], reviews: [],
  };
  vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([{ key: 'doctor-registry:acc:NC-DOC-SYNTHETIC', value: JSON.stringify(account) }] as any);
  vi.mocked(prisma.platformSetting.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.user.upsert).mockImplementation(async (args: any) => {
    expect(args.create.doctor.create.isDemo).toBe(false);
    expect(JSON.parse(args.create.doctor.create.languages)).toEqual(['Tamil', 'English']);
    Object.assign(doctor, args.create.doctor.create);
    return { id: 'user-synthetic', role: 'DOCTOR', deletedAt: null, passwordHash: account.passwordHash, doctor } as any;
  });
  vi.mocked(prisma.doctorProfile.findUnique).mockResolvedValue(doctor);
  vi.mocked(prisma.doctorProfile.findMany).mockImplementation(async (args: any) => {
    expect(args.where.isDemo).toBe(false);
    return doctor.isDemo ? [] : [doctor];
  });
  vi.mocked(prisma.doctorProfile.findFirst).mockResolvedValue(doctor);
  vi.mocked(prisma.appointment.findMany).mockResolvedValue([]);
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback(prisma));
  vi.mocked(prisma.doctorAvailability.deleteMany).mockImplementation(async () => {
    doctor.availabilities = [];
    return { count: 0 };
  });
  vi.mocked(prisma.doctorAvailability.createMany).mockImplementation(async (args: any) => {
    doctor.availabilities = args.data;
    return { count: args.data.length };
  });

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 'user-synthetic', name: account.name, email: account.email, role: 'DOCTOR', emailVerified: true };
    next();
  });
  app.use('/api', doctorRegistryRouter);
  app.use('/api/doctor', doctorRouter);
  app.use('/api/doctors', doctorsRouter);
  app.use(errorHandler);

  const login = await request(app).post('/api/doctor-registry/login').send({ identifier: account.email, password });
  expect(login.status).toBe(200);
  const tomorrow = DateTime.now().setZone('Asia/Kolkata').plus({ days: 1 });
  const publish = await request(app).put('/api/doctor/availability').send({ windows: [{
    weekday: tomorrow.weekday % 7, startMinute: 600, endMinute: 660, mode: 'ONLINE', slotMinutes: 30,
  }] });
  expect(publish.status).toBe(200);
  const directory = await request(app).get('/api/doctors?bookable=true&limit=50');
  expect(directory.status).toBe(200);
  expect(directory.body.doctors).toHaveLength(1);
  expect(directory.body.doctors[0].nextAvailable).toBeTruthy();
  expect(directory.body.doctors[0].languages).toEqual(['Tamil', 'English']);
  const availability = await request(app).get(`/api/doctors/${doctor.slug}/availability?mode=ONLINE&days=14`);
  expect(availability.status).toBe(200);
  expect(availability.body.bookable).toBe(true);
  expect(availability.body.days.find((day: any) => day.date === tomorrow.toISODate()).slots).toHaveLength(2);
});
