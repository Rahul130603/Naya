import '../config/env';
import { prisma } from '../config/prisma';
import { hashPassword } from '../services/passwords';

export async function configureAdmin(email: string, password: string, currentEmail?: string) {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new Error('Enter a valid email address.');
  if (!password || password.length < 8) throw new Error('Enter a password with at least 8 characters.');
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async tx => {
    const existing = await tx.user.findUnique({ where: { email: normalized } });
    if (existing && (existing.role !== 'ADMIN' || existing.deletedAt)) {
      throw new Error('The requested email belongs to a different or deleted account.');
    }
    const admins = await tx.user.findMany({ where: { role: 'ADMIN', deletedAt: null }, select: { id: true, email: true } });
    const target = currentEmail
      ? admins.find(user => user.email === currentEmail.trim().toLowerCase())
      : existing || (admins.length === 1 ? admins[0] : undefined);
    if (currentEmail && !target) throw new Error('The specified existing admin was not found.');
    if (!target && admins.length) throw new Error('Multiple admin accounts exist. Specify --current-email to choose the account.');
    if (existing && target && existing.id !== target.id) throw new Error('The new email already belongs to another admin.');
    const user = target
      ? await tx.user.update({ where: { id: target.id }, data: { email: normalized, passwordHash, emailVerified: true } })
      : await tx.user.create({ data: { email: normalized, passwordHash, role: 'ADMIN', name: 'Nayacura Admin', emailVerified: true } });
    await tx.adminProfile.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
    await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await tx.mfaChallenge.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    return { email: user.email };
  });
}

async function main() {
  const args = process.argv.slice(2);
  const email = args[args.indexOf('--email') + 1];
  if (!args.includes('--email')) throw new Error('Pass --email and supply the password through standard input.');
  const currentEmail = args.includes('--current-email') ? args[args.indexOf('--current-email') + 1] : undefined;
  if (process.stdin.isTTY) throw new Error('Supply the password through standard input using the documented hidden prompt.');
  let password = '';
  for await (const chunk of process.stdin) password += chunk.toString();
  const result = await configureAdmin(email, password.replace(/\r?\n$/, ''), currentEmail);
  console.log(`Admin account configured for ${result.email}. Existing sessions revoked. MFA settings preserved.`);
}
if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : 'Admin setup failed.');
    process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}
