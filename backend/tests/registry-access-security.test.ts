import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/prisma', () => ({ prisma: {
  platformSetting: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), upsert: vi.fn(), create: vi.fn() },
  user: { findUnique: vi.fn(), update: vi.fn() },
  session: { updateMany: vi.fn() },
  passwordResetToken: { updateMany: vi.fn() },
  patientProfile: { findUnique: vi.fn() },
  doctorProfile: { findUnique: vi.fn() },
  medicalDocument: { findFirst: vi.fn() },
  $transaction: vi.fn(),
} }));

import { prisma } from '../src/config/prisma';
import { doctorRegistryRouter } from '../src/routes/doctorRegistry';
import { practiceScheduleRouter } from '../src/routes/practiceSchedule';
import { patientRouter } from '../src/routes/patient';
import { doctorRouter } from '../src/routes/doctor';
import { adminRouter } from '../src/routes/admin';
import { hashPassword, verifyPassword } from '../src/services/passwords';
import { errorHandler } from '../src/utils/http';

const ownEmail = 'own@clinic.test';
const otherEmail = 'other@clinic.test';
const password = 'CurrentPassword123!';
const newPassword = 'UpdatedPassword123!';
const own = { id: 'NC-OWN', name: 'Own Doctor', email: ownEmail, approvedAt: '2026-01-01' };
const other = { id: 'NC-OTHER', name: 'Other Doctor', email: otherEmail, approvedAt: '2026-01-01' };

function app(role?: string) {
  const server = express();
  server.use(express.json());
  if (role) server.use((req, _res, next) => {
    req.user = { id: 'user-own', email: ownEmail, name: own.name, role, emailVerified: true };
    next();
  });
  server.use('/api', doctorRegistryRouter);
  server.use('/api', practiceScheduleRouter);
  server.use('/api/patient', patientRouter);
  server.use('/api/doctor', doctorRouter);
  server.use('/api/admin', adminRouter);
  server.use(errorHandler);
  return server;
}

beforeEach(async () => {
  vi.resetAllMocks();
  const passwordHash = await hashPassword(password);
  vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([
    { key: 'doctor-registry:acc:NC-OWN', value: JSON.stringify({ ...own, passwordHash }) },
    { key: 'doctor-registry:acc:NC-OTHER', value: JSON.stringify({ ...other, passwordHash }) },
  ] as never);
  vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
  vi.mocked(prisma.$transaction).mockImplementation(async callback => (callback as Function)(prisma));
});

describe('Patient, clinician and admin route boundaries', () => {
  it.each([
    [undefined, '/api/patient/documents', 401],
    [undefined, '/api/doctor/overview', 401],
    [undefined, '/api/admin/overview', 401],
    ['PATIENT', '/api/doctor/overview', 403],
    ['PATIENT', '/api/admin/overview', 403],
    ['DOCTOR', '/api/patient/documents', 403],
    ['DOCTOR', '/api/admin/overview', 403],
    ['ADMIN', '/api/patient/documents', 403],
    ['ADMIN', '/api/doctor/overview', 403],
    ['STORE_MANAGER', '/api/patient/documents', 403],
    ['STORE_MANAGER', '/api/doctor/overview', 403],
    ['STORE_MANAGER', '/api/admin/overview', 403],
  ] as const)('blocks %s access to %s', async (role, endpoint, status) => {
    await request(app(role)).get(endpoint).expect(status);
    expect(prisma.patientProfile.findUnique).not.toHaveBeenCalled();
    expect(prisma.doctorProfile.findUnique).not.toHaveBeenCalled();
    expect(prisma.medicalDocument.findFirst).not.toHaveBeenCalled();
  });

  it('does not expose another patient document through download or deletion', async () => {
    vi.mocked(prisma.patientProfile.findUnique).mockResolvedValue({ id: 'patient-own', userId: 'user-own' } as never);
    const document = { id: 'private-document', patientId: 'patient-other' };
    vi.mocked(prisma.medicalDocument.findFirst).mockImplementation(async ({ where }) =>
      where?.id === document.id && where?.patientId === document.patientId ? document as never : null);
    await request(app('PATIENT')).get('/api/patient/documents/private-document/download').expect(404);
    await request(app('PATIENT')).delete('/api/patient/documents/private-document').expect(404);
  });
});

describe('Practice schedule ownership', () => {
  const schedule = { doctorName: own.name, schedule: { days: {} } };
  it.each([undefined, 'PATIENT', 'STORE_MANAGER'])('rejects schedule writes by %s', async role => {
    await request(app(role)).put('/api/practice-schedule').send(schedule).expect(role ? 403 : 401);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
  });
  it('rejects another clinician schedule', async () => {
    await request(app('DOCTOR')).put('/api/practice-schedule').send({ ...schedule, doctorName: other.name }).expect(403);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
  });
  it.each(['DOCTOR', 'ADMIN'])('allows authorized %s schedule writes', async role => {
    vi.mocked(prisma.platformSetting.upsert).mockResolvedValue({ updatedAt: new Date() } as never);
    await request(app(role)).put('/api/practice-schedule').send(schedule).expect(200);
    expect(prisma.platformSetting.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { key: 'practice-schedule:own doctor' } }));
  });
});

describe('Public clinician application integrity', () => {
  const application = { id: 'DOC-REQUEST', fullName: 'New Doctor', email: 'new@clinic.test', city: 'Chennai', languages: 'Tamil', specialty: 'Therapy', qualification: 'MBBS', experience: '5', council: 'Medical Council', regNo: 'TEST-REG' };
  it('always creates pending applications despite a client-supplied approval status', async () => {
    await request(app()).post('/api/doctor-registry/applications').send({ ...application, status: 'approved' }).expect(201);
    const saved = JSON.parse(String(vi.mocked(prisma.platformSetting.create).mock.calls[0][0].data.value));
    expect(saved.status).toBe('pending');
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
  });
  it('rejects reused references instead of overwriting an existing application', async () => {
    vi.mocked(prisma.platformSetting.create).mockRejectedValue({ code: 'P2002' });
    await request(app()).post('/api/doctor-registry/applications').send(application).expect(409);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
    expect(prisma.platformSetting.update).not.toHaveBeenCalled();
  });
});

describe('Clinician registry profile ownership', () => {
  it.each([undefined, 'PATIENT', 'STORE_MANAGER'])('rejects profile writes by %s', async role => {
    await request(app(role)).post('/api/doctor-registry/profile').send(own).expect(role ? 403 : 401);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
    expect(prisma.platformSetting.update).not.toHaveBeenCalled();
  });

  it('rejects another clinician email before any profile is written', async () => {
    await request(app('DOCTOR')).post('/api/doctor-registry/profile').send(other).expect(403);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
  });

  it('cannot update a second account using an ID with the session email', async () => {
    await request(app('DOCTOR')).post('/api/doctor-registry/profile').send({ ...own, id: other.id }).expect(403);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
    expect(prisma.platformSetting.update).not.toHaveBeenCalled();
  });

  it('updates only the signed-in clinician account', async () => {
    await request(app('DOCTOR')).post('/api/doctor-registry/profile').send({ ...own, city: 'Madurai' }).expect(200);
    expect(prisma.platformSetting.update).toHaveBeenCalledTimes(1);
    expect(prisma.platformSetting.update).toHaveBeenCalledWith(expect.objectContaining({ where: { key: 'doctor-registry:acc:NC-OWN' } }));
  });
});

describe('Clinician password target binding', () => {
  it('rejects mismatched account ID/email even when the supplied email password is valid', async () => {
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([
      { key: 'doctor-registry:acc:NC-OTHER', value: JSON.stringify(other) },
      { key: 'doctor-registry:acc:NC-OWN', value: JSON.stringify(own) },
    ] as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-own', email: ownEmail, role: 'DOCTOR', deletedAt: null, passwordHash: await hashPassword(password),
    } as never);
    await request(app()).post('/api/doctor-registry/change-password').send({
      id: other.id, email: ownEmail, currentPassword: password, newPassword,
    }).expect(400);
    expect(prisma.platformSetting.update).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('does not create a clinician account from a password-change request', async () => {
    await request(app()).post('/api/doctor-registry/change-password').send({
      id: 'NC-NEW', email: 'new@clinic.test', newPassword,
    }).expect(400);
    expect(prisma.platformSetting.upsert).not.toHaveBeenCalled();
  });

  it('rejects accounts without credentials instead of setting an unverified password', async () => {
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([
      { key: 'doctor-registry:acc:NC-OWN', value: JSON.stringify(own) },
    ] as never);
    await request(app()).post('/api/doctor-registry/change-password').send({ email: ownEmail, newPassword }).expect(400);
    expect(prisma.platformSetting.update).not.toHaveBeenCalled();
  });

  it('requires the current password', async () => {
    await request(app()).post('/api/doctor-registry/change-password').send({ email: ownEmail, newPassword }).expect(400);
    expect(prisma.platformSetting.update).not.toHaveBeenCalled();
  });

  it('preserves legacy credential changes with a valid current password', async () => {
    await request(app()).post('/api/doctor-registry/change-password').send({
      id: own.id, email: ownEmail, currentPassword: password, newPassword,
    }).expect(200);
    const update = vi.mocked(prisma.platformSetting.update).mock.calls[0][0];
    const saved = JSON.parse(String(update.data.value));
    expect(update.where.key).toBe('doctor-registry:acc:NC-OWN');
    expect(await verifyPassword(newPassword, saved.passwordHash)).toBe(true);
  });

  it('revokes core-account sessions and pending reset links after a password change', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-own', email: ownEmail, role: 'DOCTOR', deletedAt: null, passwordHash: await hashPassword(password),
    } as never);
    await request(app()).post('/api/doctor-registry/change-password').send({
      id: own.id, email: ownEmail, currentPassword: password, newPassword,
    }).expect(200);
    expect(prisma.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-own', revokedAt: null }, data: { revokedAt: expect.any(Date) },
    }));
    expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-own', usedAt: null }, data: { usedAt: expect.any(Date) },
    }));
  });
});
