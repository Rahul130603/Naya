import { Router } from 'express';
import { performance } from 'node:perf_hooks';
import {
  ensureMinimumDuration,
  hashPassword,
  verifyPassword,
  verifyPasswordConstantTime,
} from '../services/passwords';
import { logger } from '../utils/logger';
import { beginAdminMfa, completeAdminMfa } from '../services/adminMfa';
import {
  consumeRegistryPasswordResetToken,
  createRegistryPasswordResetToken,
  findRegistryAccountByEmail,
} from './doctorRegistry';
import { z as schemaZ } from 'zod/v3';
import type { z } from 'zod/v3';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { asyncHandler, validate } from '../utils/http';
import {
  accountDeletionSchema,
  changePasswordSchema,
  doctorApplicationSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../validators/schemas';
import {
  createSession,
  normalizeEmail,
  revokeAllSessions,
  revokeCurrentSession,
  userPayload,
} from '../services/authService';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { authLimiter, formLimiter } from '../middleware/rateLimit';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors';
import { hashToken, randomToken } from '../utils/crypto';
import { audit } from '../utils/audit';
import { sendDoctorApplicationReceived, sendPasswordReset, sendPatientWelcomeEmail, sendVerificationEmail } from '../services/mailer';
import { supportReference } from '../utils/crypto';
import { clearAuthCookies } from '../middleware/csrf';
import { discardApplicationDocument, storeApplicationDocument } from '../services/clinicianApplicationDocuments';
import { EMAIL_ALREADY_USED_MESSAGE, isEmailUsedInRegistry } from './doctorRegistry';

export const authRouter = Router();

authRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

authRouter.get('/csrf', (req, res) => {
  res.json({ csrfToken: req.cookies?.nayacura_csrf || null });
});

authRouter.post('/doctor-applications', formLimiter, validate(doctorApplicationSchema), asyncHandler(async (req, res) => {
  const input = req.body as z.infer<typeof doctorApplicationSchema>;
  const normalizedEmail = normalizeEmail(input.email);
  if (await isEmailUsedInRegistry(normalizedEmail)) {
    throw new AppError(EMAIL_ALREADY_USED_MESSAGE, 409, 'ACCOUNT_EXISTS');
  }
  const specialty = await prisma.specialization.findUnique({ where: { slug: input.specialization } });
  if (!specialty) throw new AppError('Choose an available specialty.', 422, 'INVALID_SPECIALTY');

  const passwordHash = await hashPassword(randomToken(32));
  const documents: Awaited<ReturnType<typeof storeApplicationDocument>>[] = [];
  let user;
  try {
    documents.push(await storeApplicationDocument('registrationCertificate', input.registrationCertificate));
    if (input.resume) documents.push(await storeApplicationDocument('resume', input.resume));

    user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: input.name,
        role: 'DOCTOR',
        passwordHash,
        doctor: { create: {
          slug: `clinician-${randomToken(12)}`,
          title: specialty.name,
          gender: 'UNSPECIFIED',
          bio: '',
          approach: '',
          city: input.city,
          experienceYears: input.experienceYears,
          languages: JSON.stringify(input.languages),
          feePaise: 0,
          onlineEnabled: false,
          inPersonEnabled: false,
          status: 'PENDING',
          verified: false,
          isDemo: env.isDemo,
          specializations: { create: { specializationId: specialty.id, isPrimary: true } },
          credentials: { create: [
            { type: 'QUALIFICATION', title: input.qualification, institution: input.institution, year: input.graduationYear },
            { type: 'MEDICAL_REGISTRATION', title: 'Professional registration', council: input.council, registrationNumber: input.registrationNumber },
            ...documents,
          ] },
        } },
        consents: { create: { type: 'PRIVACY', granted: true, version: 'draft-2026-11' } },
      },
    });
  } catch (error) {
    await Promise.all(documents.map((document) => discardApplicationDocument(document.note)));
    throw error;
  }
  await audit({ req, actorId: user.id, actorRole: 'DOCTOR', action: 'DOCTOR_APPLICATION_SUBMITTED', entityType: 'User', entityId: user.id });
  const receipt = await sendDoctorApplicationReceived(user.email, user.name);
  res.status(201).json({ status: 'PENDING', acknowledgementSent: receipt.delivered });
}));

authRouter.post(
  '/register',
  authLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body as {
      name: string;
      email: string;
      password: string;
    };
    const normalized = normalizeEmail(email);
    const existing = (await isEmailUsedInRegistry(normalized))
      || Boolean(await prisma.user.findUnique({ where: { email: normalized } }));
    if (existing) {
      throw new AppError(EMAIL_ALREADY_USED_MESSAGE, 409, 'ACCOUNT_EXISTS');
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name,
          email: normalized,
          passwordHash,
          role: 'PATIENT',
          patient: {
            create: {
              ageConfirmed: true,
              preferredLanguage: 'en',
            },
          },
        },
        include: { patient: true },
      });
      await tx.consentRecord.create({
        data: {
          userId: created.id,
          type: 'PRIVACY_NOTICE_AND_TERMS',
          granted: true,
          version: 'draft-2026-11',
        },
      });
      return created;
    });

    const verificationToken = randomToken(32);
    await prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(verificationToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const verifyUrl = `${env.APP_URL}/verify-email?token=${verificationToken}`;
    const welcomeResult = await sendPatientWelcomeEmail(user.email, user.name);
    await sendVerificationEmail(user.email, verifyUrl);
    if (env.isDemo && !env.smtpConfigured) {
      console.info(`[nayacura demo] Verification link for local testing: ${verifyUrl}`);
    }

    await createSession(req, res, user.id);
    await audit({
      req,
      actorId: user.id,
      actorRole: 'PATIENT',
      action: 'AUTH_REGISTER',
      entityType: 'User',
      entityId: user.id,
    });

    const payload = await userPayload(user.id);
    res.status(201).json({
      user: payload,
      welcomeEmailSent: welcomeResult.delivered,
      welcomeEmailPreviewUrl: welcomeResult.previewUrl,
      message:
        'Your private account has been created. Please verify your email when you can — you can still explore your dashboard.',
      demoVerificationLink: env.isDemo && !env.smtpConfigured ? verifyUrl : undefined,
    });
  }),
);

authRouter.post(
  '/login',
  authLimiter,
  optionalAuth,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const startedAt = performance.now();
    const { email, password, role } = req.body as {
      email: string;
      password: string;
      role?: string;
    };
    const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
    const activeUser = user && !user.deletedAt ? user : null;
    const valid = await verifyPasswordConstantTime(password, activeUser?.passwordHash);
    if (!activeUser || !valid) {
      await ensureMinimumDuration(startedAt);
      throw new UnauthorizedError('Email or password is incorrect.');
    }
    if (role && activeUser.role !== role) {
      throw new ForbiddenError(
        'This account is not authorised for that portal. Use the sign-in page that matches your role.',
      );
    }

    if (activeUser.role === 'DOCTOR') {
      const doctor = await prisma.doctorProfile.findUnique({ where: { userId: activeUser.id } });
      if (!doctor?.verified || doctor.status !== 'VERIFIED') {
        throw new ForbiddenError('Clinician access requires admin approval.');
      }
    }

    if (activeUser.role === 'ADMIN') {
      res.setHeader('Cache-Control', 'no-store');
      // Local development shortcut for the demo admin console. Production keeps
      // the authenticator requirement unconditionally.
      if (req.body?.skipMfa === true && !env.isProduction) {
        await createSession(req, res, activeUser.id, true);
        await prisma.user.update({ where: { id: activeUser.id }, data: { lastLoginAt: new Date() } });
        await audit({ req, actorId: activeUser.id, actorRole: 'ADMIN', action: 'ADMIN_MFA_SKIPPED_DEV', entityType: 'User', entityId: activeUser.id });
        res.json({ user: await userPayload(activeUser.id) });
        return;
      }
      res.status(202).json(await beginAdminMfa(activeUser.id, activeUser.email));
      return;
    }
    if (!activeUser.passwordHash.startsWith('$argon2id$')) {
      await prisma.user.update({ where: { id: activeUser.id }, data: { passwordHash: await hashPassword(password) } });
    }
    await prisma.user.update({ where: { id: activeUser.id }, data: { lastLoginAt: new Date() } });
    await createSession(req, res, activeUser.id);
    await audit({
      req,
      actorId: activeUser.id,
      actorRole: activeUser.role,
      action: 'AUTH_LOGIN',
      entityType: 'User',
      entityId: activeUser.id,
    });

    res.json({ user: await userPayload(activeUser.id) });
  }),
);

authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    await revokeCurrentSession(req, res);
    await audit({
      req,
      action: 'AUTH_LOGOUT',
      entityType: 'Session',
      entityId: req.sessionId || null,
    });
    res.json({ message: 'Signed out.' });
  }),
);

authRouter.get(
  '/me',
  optionalAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) return res.json({ user: null });
    const payload = await userPayload(req.user.id);
    if (!payload) return res.json({ user: null });
    res.json({ user: payload });
  }),
);

authRouter.post(
  '/forgot-password',
  authLimiter,
  validate(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const startedAt = performance.now();
    const { email } = req.body as { email: string };
    const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) }, include: { doctor: true } });
    if (user && !user.deletedAt && (user.role !== 'DOCTOR' || (user.doctor?.verified && user.doctor.status === 'VERIFIED'))) {
      const rawToken = randomToken(32);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      const resetUrl = `${env.APP_URL}/reset-password?token=${rawToken}${user.role === 'DOCTOR' ? '&portal=doctor' : user.role === 'ADMIN' ? '&portal=admin' : ''}`;
      if (env.isDemo && !env.smtpConfigured && user.role !== 'DOCTOR') {
        console.info(`[nayacura demo] Password reset link for local testing: ${resetUrl}`);
      }
      // Send email and audit asynchronously so SMTP network latency cannot reveal account existence.
      void sendPasswordReset(user.email, resetUrl).catch((error) => {
        logger.warn('auth.forgot_password_mail_failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
      void audit({
        req,
        actorId: user.id,
        actorRole: user.role,
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        entityType: 'User',
        entityId: user.id,
      }).catch((error) => {
        logger.warn('auth.forgot_password_audit_failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    } else {
      // Also support doctor/patient accounts stored in the shared PlatformSetting registry.
      const registryAccount = await findRegistryAccountByEmail(email);
      if (registryAccount) {
        const rawToken = randomToken(32);
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
        await createRegistryPasswordResetToken(registryAccount, hashToken(rawToken), expiresAt);
        const resetUrl = `${env.APP_URL}/reset-password?token=${rawToken}${registryAccount.role === 'doctor' ? '&portal=doctor' : ''}`;
        void sendPasswordReset(registryAccount.email, resetUrl).catch((error) => {
          logger.warn('auth.forgot_password_registry_mail_failed', {
            error: error instanceof Error ? error.message : String(error),
          });
        });
      }
    }
    await ensureMinimumDuration(startedAt);
    res.json({
      message:
        'If an account exists for that email, a reset link has been sent. For local demo without SMTP, check the API terminal.',
    });
  }),
);

authRouter.post(
  '/reset-password',
  authLimiter,
  validate(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body as { token: string; password: string };
    const tokenHash = hashToken(token);
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { doctor: true } } },
    });
    if (!record) {
      const passwordHash = await hashPassword(password);
      const resetRegistry = await consumeRegistryPasswordResetToken(tokenHash, passwordHash);
      if (resetRegistry) {
        res.json({ message: 'Your password has been updated. Please sign in again.' });
        return;
      }
    }
    if (!record || record.usedAt || record.expiresAt <= new Date() || record.user.deletedAt ||
      (record.user.role === 'DOCTOR' && (!record.user.doctor?.verified || record.user.doctor.status !== 'VERIFIED'))) {
      throw new AppError(
        'This reset link is invalid or has expired. Please request a new one.',
        400,
        'INVALID_RESET_TOKEN',
      );
    }
    const passwordHash = await hashPassword(password);
    await prisma.$transaction(async (tx) => {
      const usedAt = new Date();
      const updated = await tx.user.updateMany({
        where: { id: record.userId, passwordHash: record.user.passwordHash, deletedAt: null },
        data: { passwordHash },
      });
      if (!updated.count) throw new AppError('This password link is invalid or has expired.', 400, 'INVALID_RESET_TOKEN');
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: usedAt } },
        data: { usedAt },
      });
      if (!claimed.count) throw new AppError('This password link is invalid or has expired.', 400, 'INVALID_RESET_TOKEN');
      await tx.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt } });
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: usedAt },
      });
    });
    await audit({
      req,
      actorId: record.userId,
      actorRole: record.user.role,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: record.userId,
    });
    res.json({ message: 'Your password has been updated. Please sign in again.' });
  }),
);

authRouter.post('/change-password', requireAuth, authLimiter, validate(changePasswordSchema), asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await verifyPassword(req.body.currentPassword, user.passwordHash))) {
    throw new AppError('Current password is incorrect.', 400, 'INCORRECT_PASSWORD');
  }
  const passwordHash = await hashPassword(req.body.password);
  await prisma.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({ where: { id: user.id, passwordHash: user.passwordHash }, data: { passwordHash } });
    if (!updated.count) throw new AppError('Your password changed. Sign in again.', 409, 'PASSWORD_CHANGED');
    const now = new Date();
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
    await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
  });
  clearAuthCookies(res);
  await audit({ req, action: 'AUTH_PASSWORD_CHANGED', entityType: 'User', entityId: user.id });
  res.json({ message: 'Password updated. Sign in with your new password.' });
}));

authRouter.post(
  '/verify-email',
  formLimiter,
  validate(verifyEmailSchema),
  asyncHandler(async (req, res) => {
    const { token } = req.body as { token: string };
    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!record || record.expiresAt <= new Date()) {
      throw new AppError(
        'This verification link is invalid or has expired.',
        400,
        'INVALID_VERIFICATION_TOKEN',
      );
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { emailVerified: true } }),
      prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);
    await audit({
      req,
      actorId: record.userId,
      action: 'AUTH_EMAIL_VERIFIED',
      entityType: 'User',
      entityId: record.userId,
    });
    res.json({ message: 'Your email address is verified.' });
  }),
);

authRouter.post(
  '/resend-verification',
  requireAuth,
  authLimiter,
  asyncHandler(async (req, res) => {
    if (req.user!.emailVerified) {
      return res.json({ message: 'Your email is already verified.' });
    }
    const token = randomToken(32);
    await prisma.emailVerificationToken.create({
      data: {
        userId: req.user!.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const verifyUrl = `${env.APP_URL}/verify-email?token=${token}`;
    await sendVerificationEmail(req.user!.email, verifyUrl);
    if (env.isDemo && !env.smtpConfigured) {
      console.info(`[nayacura demo] Verification link for local testing: ${verifyUrl}`);
    }
    res.json({
      message: env.smtpConfigured
        ? 'Verification email sent.'
        : 'Email delivery is not configured. In local demo mode, the link is printed in the API terminal.',
    });
  }),
);

authRouter.get(
  '/sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sessions = await prisma.session.findMany({
      where: { userId: req.user!.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
      select: {
        id: true,
        userAgent: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
      },
    });
    res.json({
      sessions: sessions.map((session) => ({
        ...session,
        current: session.id === req.sessionId,
        createdAt: session.createdAt.toISOString(),
        lastSeenAt: session.lastSeenAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
      })),
    });
  }),
);

authRouter.delete(
  '/sessions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await prisma.session.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!session) throw new NotFoundError('That session could not be found.');
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    await audit({
      req,
      action: 'AUTH_SESSION_REVOKED',
      entityType: 'Session',
      entityId: session.id,
    });
    if (session.id === req.sessionId) {
      clearAuthCookies(res);
    }
    res.status(204).end();
  }),
);

authRouter.post(
  '/logout-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    await revokeAllSessions(req.user!.id, req.sessionId);
    await audit({ req, action: 'AUTH_ALL_OTHER_SESSIONS_REVOKED', entityType: 'User', entityId: req.user!.id });
    res.json({ message: 'All other sessions have been signed out.' });
  }),
);

authRouter.post(
  '/account-deletion',
  requireAuth,
  formLimiter,
  validate(accountDeletionSchema),
  asyncHandler(async (req, res) => {
    if (req.user!.role !== 'PATIENT') {
      throw new ForbiddenError('This self-service request is available to patient accounts.');
    }
    const patient = await prisma.patientProfile.findUnique({ where: { userId: req.user!.id } });
    if (!patient) throw new NotFoundError('Patient profile not found.');
    const reference = supportReference();
    await prisma.$transaction([
      prisma.patientProfile.update({
        where: { id: patient.id },
        data: { deletionRequestedAt: new Date() },
      }),
      prisma.supportTicket.create({
        data: {
          reference,
          userId: req.user!.id,
          name: req.user!.name,
          email: req.user!.email,
          category: 'PRIVACY',
          subject: 'Account deletion request',
          priority: 'HIGH',
          status: 'OPEN',
          messages: {
            create: {
              authorUserId: req.user!.id,
              authorRole: 'PATIENT',
              body: 'Account deletion requested through the privacy dashboard. Production handling must verify identity and apply lawful clinical-record retention.',
            },
          },
        },
      }),
      prisma.auditLog.create({
        data: {
          actorId: req.user!.id,
          actorRole: 'PATIENT',
          action: 'ACCOUNT_DELETION_REQUESTED',
          entityType: 'User',
          entityId: req.user!.id,
          metadata: JSON.stringify({ reference }),
        },
      }),
    ]);
    await revokeAllSessions(req.user!.id);
    clearAuthCookies(res);
    res.json({
      message:
        'Your deletion request has been logged. This demo does not delete clinical or payment records automatically; a production process must verify identity and apply lawful retention rules.',
      reference,
    });
  }),
);

authRouter.post('/admin/mfa/verify', authLimiter, validate(schemaZ.object({
  challenge: schemaZ.string().min(32).max(100), code: schemaZ.string().regex(/^\d{6}$/),
})), asyncHandler(async (req, res) => {
  const user = await completeAdminMfa(req.body.challenge, req.body.code);
  await createSession(req, res, user.id, true);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ req, actorId: user.id, actorRole: 'ADMIN', action: 'ADMIN_MFA_LOGIN', entityType: 'User', entityId: user.id });
  res.json({ user: await userPayload(user.id) });
}));

authRouter.get('/sessions', requireAuth, asyncHandler(async (req, res) => {
  const sessions = await prisma.session.findMany({ where: { userId: req.user!.id, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, userAgent: true, createdAt: true, expiresAt: true, lastSeenAt: true } });
  res.json({ sessions: sessions.map(s => ({ ...s, current: s.id === req.sessionId })) });
}));
authRouter.delete('/sessions/:id', requireAuth, asyncHandler(async (req, res) => {
  await prisma.session.updateMany({ where: { id: req.params.id, userId: req.user!.id }, data: { revokedAt: new Date() } });
  if (req.params.id === req.sessionId) clearAuthCookies(res);
  res.json({ message: 'Session revoked.' });
}));
