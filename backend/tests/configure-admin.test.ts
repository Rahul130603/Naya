import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/config/env', () => ({}));
vi.mock('../src/config/prisma', () => ({ prisma: {
  $transaction: vi.fn(), user: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
  adminProfile: { upsert: vi.fn() }, session: { updateMany: vi.fn() },
  passwordResetToken: { updateMany: vi.fn() }, mfaChallenge: { updateMany: vi.fn() },
} }));
vi.mock('../src/services/passwords', () => ({ hashPassword: vi.fn(async () => 'hashed-password') }));
import { prisma } from '../src/config/prisma';
import { configureAdmin } from '../src/scripts/configureAdmin';
const email = 'admin@example.test';
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation(async callback => (callback as Function)(prisma));
  vi.mocked(prisma.user.findMany).mockResolvedValue([]);
});
it('updates the single existing admin and invalidates old login credentials', async () => {
  vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 'admin', email: 'old@example.test' }] as never);
  vi.mocked(prisma.user.update).mockResolvedValue({ id: 'admin', email } as never);
  await expect(configureAdmin(email, 'Test-password-123')).resolves.toEqual({ email });
  expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'admin' }, data: expect.objectContaining({ email, passwordHash: 'hashed-password' }) }));
  expect(prisma.adminProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: {} }));
  expect(prisma.session.updateMany).toHaveBeenCalled();
  expect(prisma.passwordResetToken.updateMany).toHaveBeenCalled();
  expect(prisma.mfaChallenge.updateMany).toHaveBeenCalled();
});
it('rejects an email belonging to a patient', async () => {
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 'patient', role: 'PATIENT' } as never);
  await expect(configureAdmin(email, 'Test-password-123')).rejects.toThrow('different or deleted account');
  expect(prisma.user.update).not.toHaveBeenCalled();
});
it('requires selection when there are multiple admins', async () => {
  vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 'one', email: 'one@example.test' }, { id: 'two', email: 'two@example.test' }] as never);
  await expect(configureAdmin(email, 'Test-password-123')).rejects.toThrow('--current-email');
});
it('does not change an administrator when the email is invalid', async () => {
  await expect(configureAdmin('admin@gmail', 'Test-password-123')).rejects.toThrow('valid email');
  expect(prisma.$transaction).not.toHaveBeenCalled();
});
it('creates an administrator only when no existing admin exists', async () => {
  vi.mocked(prisma.user.create).mockResolvedValue({ id: 'new-admin', email } as never);
  await configureAdmin(email, 'Test-password-123');
  expect(prisma.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ role: 'ADMIN', email }) }));
});
