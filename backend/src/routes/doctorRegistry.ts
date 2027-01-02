import { Router } from 'express';
import { performance } from 'node:perf_hooks';
import { z } from 'zod/v3';
import { prisma } from '../config/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { authLimiter, formLimiter } from '../middleware/rateLimit';
import {
  ensureMinimumDuration,
  hashPassword,
  isPasswordHash,
  timingSafeTextEqual,
  verifyPasswordConstantTime,
} from '../services/passwords';
import { audit } from '../utils/audit';
import { asyncHandler, validate } from '../utils/http';
import { createSession } from '../services/authService';
import { ConflictError, ForbiddenError } from '../utils/errors';

const GENERIC_LOGIN_ERROR = 'Email or password is incorrect.';

/**
 * Shared clinician application and approved profile registry backed by
 * PlatformSetting so new doctor registrations, admin approvals, logins, and
 * the public Consult Sexology directory stay synchronized across devices.
 */
export const doctorRegistryRouter = Router();

const APP_PREFIX = 'doctor-registry:app:';
const ACC_PREFIX = 'doctor-registry:acc:';
const PROFILE_PREFIX = 'doctor-registry:profile:';
const PATIENT_ACC_PREFIX = 'patient-registry:acc:';

export const EMAIL_ALREADY_USED_MESSAGE =
  'This email is already used. Please sign in or use a different email address.';

const RESERVED_PLATFORM_EMAILS = new Set([
  'dr.arvind@nayacura.clinic',
  'suresh.kumar@nayacura.patient',
  'admin@nayacura.internal',
  'dr.annamalai@medtrust.org',
  'dr.sneha@vitalityclinic.in',
  'hello@nayacura.com',
  'support@nayacura.com',
  'patient@nayacura.demo',
  'doctor@nayacura.demo',
  'admin@nayacura.demo',
  'ishaan.kapoor@nayacura.demo',
]);

const patientAccountSchema = z.object({
  id: z.string().trim().min(3).max(60),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(160),
  city: z.string().trim().max(120).optional(),
  createdAt: z.string().optional(),
});

export function normalizeRegistryEmail(email: string) {
  return String(email || '').trim().toLowerCase();
}

export async function isEmailUsedInRegistry(
  rawEmail: string,
  options: { excludeApplicationId?: string } = {},
): Promise<boolean> {
  const normalized = normalizeRegistryEmail(rawEmail);
  if (!normalized) return false;
  if (RESERVED_PLATFORM_EMAILS.has(normalized)) return true;

  const [existingUser, appRows, accRows, patientRows] = await Promise.all([
    prisma.user.findUnique({ where: { email: normalized }, select: { id: true } }),
    prisma.platformSetting.findMany({ where: { key: { startsWith: APP_PREFIX } } }),
    prisma.platformSetting.findMany({ where: { key: { startsWith: ACC_PREFIX } } }),
    prisma.platformSetting.findMany({ where: { key: { startsWith: PATIENT_ACC_PREFIX } } }),
  ]);

  if (existingUser) return true;

  for (const row of appRows) {
    const parsed = parseJson<Record<string, unknown>>(row.value);
    if (!parsed) continue;
    if (options.excludeApplicationId && String(parsed.id || '') === options.excludeApplicationId) {
      continue;
    }
    if (normalizeRegistryEmail(String(parsed.email || '')) === normalized) {
      return true;
    }
  }

  for (const row of [...accRows, ...patientRows]) {
    const parsed = parseJson<Record<string, unknown>>(row.value);
    if (!parsed) continue;
    if (normalizeRegistryEmail(String(parsed.email || '')) === normalized) {
      return true;
    }
  }

  return false;
}

const applicationSchema = z.object({
  id: z.string().trim().min(3).max(60),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  city: z.string().trim().min(1).max(120),
  languages: z.string().trim().min(1).max(200),
  specialty: z.string().trim().min(2).max(120),
  qualification: z.string().trim().min(1).max(200),
  university: z.string().trim().max(200).optional(),
  graduationYear: z.string().trim().max(10).optional(),
  experience: z.string().trim().min(1).max(40),
  council: z.string().trim().min(1).max(160),
  regNo: z.string().trim().min(1).max(80),
  certificateName: z.string().trim().max(200).optional(),
  cvName: z.string().trim().max(200).optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  submittedAt: z.string().optional(),
});

const accountSchema = z.object({
  id: z.string().trim().min(3).max(60),
  applicationId: z.string().trim().max(60).optional(),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(4).max(120),
  regNo: z.string().trim().max(80).optional(),
  council: z.string().trim().max(160).optional(),
  specialty: z.string().trim().max(120).optional(),
  qualifications: z.string().trim().max(200).optional(),
  university: z.string().trim().max(200).optional(),
  experience: z.union([z.string(), z.number()]).optional(),
  languages: z.union([z.string(), z.array(z.string())]).optional(),
  city: z.string().trim().max(120).optional(),
  clinicName: z.string().trim().max(160).optional(),
  fee: z.number().optional(),
  videoFee: z.number().optional(),
  role: z.string().optional(),
  approvedAt: z.string().optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(2).max(160),
  password: z.string().min(1).max(120),
});

const doctorProfileUpdateSchema = z.object({
  id: z.string().trim().max(60).optional(),
  email: z.string().trim().email().max(160).optional(),
  name: z.string().trim().min(2).max(120),
  regNo: z.string().trim().max(80).optional(),
  council: z.string().trim().max(160).optional(),
  specialty: z.string().trim().max(120).optional(),
  qualifications: z.string().trim().max(200).optional(),
  experience: z.union([z.string(), z.number()]).optional(),
  languages: z.union([z.string(), z.array(z.string())]).optional(),
  city: z.string().trim().max(120).optional(),
  clinic: z.string().trim().max(160).optional(),
  clinicName: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).optional(),
  about: z.string().trim().max(1000).optional(),
  fee: z.number().min(0).max(100000).optional(),
  videoFee: z.number().min(0).max(100000).optional(),
  photoUrl: z.string().max(400000).optional(),
});

const doctorChangePasswordSchema = z.object({
  id: z.string().trim().max(60).optional(),
  email: z.string().trim().email().max(160),
  name: z.string().trim().max(120).optional(),
  regNo: z.string().trim().max(80).optional(),
  council: z.string().trim().max(160).optional(),
  specialty: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  clinicName: z.string().trim().max(160).optional(),
  currentPassword: z.string().max(120).optional(),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(120),
});

function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Verifies a clinician registry password against either a modern Argon2id/bcrypt
 * hash or a legacy plaintext credential while keeping timing uniform.
 */
async function verifyRegistrySecret(
  password: string,
  account: Record<string, unknown> | null,
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (account && isPasswordHash(account.passwordHash)) {
    const valid = await verifyPasswordConstantTime(password, account.passwordHash);
    return { valid, needsUpgrade: false };
  }
  // Run dummy Argon2id work before constant-time legacy comparison so response
  // timing matches hashed accounts and never leaks whether an email exists.
  await verifyPasswordConstantTime(password, null);
  if (account && typeof account.password === 'string' && account.password.length > 0) {
    const valid = timingSafeTextEqual(account.password, password);
    return { valid, needsUpgrade: valid };
  }
  return { valid: false, needsUpgrade: false };
}

function toPublicDoctor(account: Record<string, unknown>) {
  return {
    id: account.id,
    name: account.name,
    regNo: account.regNo || 'NMC-VERIFIED',
    council: account.council || 'Medical Council',
    specialty: account.specialty || 'Clinical Sexologist',
    qualifications: account.qualifications || '',
    university: account.university || '',
    experience: account.experience || '',
    languages: account.languages || '',
    city: account.city || 'Chennai',
    clinicName: account.clinicName || account.clinic || 'Nayacura Partner Clinic',
    phone: account.phone || '',
    about: account.about || '',
    photoUrl: account.photoUrl || '',
    fee: account.fee,
    videoFee: account.videoFee,
    role: 'doctor',
    approvedAt: account.approvedAt,
  };
}

doctorRegistryRouter.get(
  '/doctor-registry/public',
  asyncHandler(async (_req, res) => {
    const [rows, profileRows] = await Promise.all([
      prisma.platformSetting.findMany({
        where: { key: { startsWith: ACC_PREFIX } },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.platformSetting.findMany({
        where: { key: { startsWith: PROFILE_PREFIX } },
      }),
    ]);
    const profiles = new Map<string, Record<string, unknown>>();
    for (const row of profileRows) {
      const parsed = parseJson<Record<string, unknown>>(row.value);
      if (parsed) profiles.set(row.key, parsed);
    }
    const doctors = rows
      .map((row) => parseJson<Record<string, unknown>>(row.value))
      .filter((item): item is Record<string, unknown> => Boolean(item && item.approvedAt))
      .map((item) => {
        const pKey = profileLookupKey(String(item.email || ''), String(item.name || ''));
        const override = pKey ? profiles.get(pKey) : undefined;
        return toPublicDoctor(override ? { ...item, ...override, id: item.id, approvedAt: item.approvedAt } : item);
      });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ doctors });
  }),
);

doctorRegistryRouter.get(
  '/doctor-registry/applications',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const rows = await prisma.platformSetting.findMany({
      where: { key: { startsWith: APP_PREFIX } },
      orderBy: { updatedAt: 'desc' },
    });
    const applications = rows
      .map((row) => parseJson<Record<string, unknown>>(row.value))
      .filter((item): item is Record<string, unknown> => Boolean(item))
      .sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ applications });
  }),
);

doctorRegistryRouter.get(
  '/registry/check-email',
  formLimiter,
  asyncHandler(async (req, res) => {
    const email = normalizeRegistryEmail(String(req.query.email || ''));
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.json({ available: true });
      return;
    }
    const used = await isEmailUsedInRegistry(email);
    res.setHeader('Cache-Control', 'no-store');
    if (used) {
      res.json({
        available: false,
        code: 'EMAIL_ALREADY_USED',
        message: EMAIL_ALREADY_USED_MESSAGE,
      });
      return;
    }
    res.json({ available: true });
  }),
);

doctorRegistryRouter.post(
  '/doctor-registry/applications',
  formLimiter,
  validate(applicationSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof applicationSchema>;
    const normalizedEmail = normalizeRegistryEmail(input.email);
    const used = await isEmailUsedInRegistry(normalizedEmail, {
      excludeApplicationId: input.id,
    });
    if (used) {
      res.status(409).json({
        code: 'EMAIL_ALREADY_USED',
        message: EMAIL_ALREADY_USED_MESSAGE,
      });
      return;
    }
    const payload = {
      ...input,
      email: normalizedEmail,
      status: 'pending',
      submittedAt: input.submittedAt || new Date().toISOString(),
    };
    try {
      await prisma.platformSetting.create({
        data: { key: `${APP_PREFIX}${input.id}`, value: JSON.stringify(payload) },
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        throw new ConflictError('This application reference is already in use.');
      }
      throw error;
    }
    res.status(201).json({ application: payload });
  }),
);

doctorRegistryRouter.post(
  '/patient-registry/accounts',
  formLimiter,
  validate(patientAccountSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof patientAccountSchema>;
    const normalizedEmail = normalizeRegistryEmail(input.email);
    const used = await isEmailUsedInRegistry(normalizedEmail);
    if (used) {
      res.status(409).json({
        code: 'EMAIL_ALREADY_USED',
        message: EMAIL_ALREADY_USED_MESSAGE,
      });
      return;
    }
    const payload = {
      id: input.id,
      name: input.name,
      email: normalizedEmail,
      role: 'patient',
      city: input.city || 'Chennai',
      createdAt: input.createdAt || new Date().toISOString(),
    };
    await prisma.platformSetting.upsert({
      where: { key: `${PATIENT_ACC_PREFIX}${normalizedEmail}` },
      create: { key: `${PATIENT_ACC_PREFIX}${normalizedEmail}`, value: JSON.stringify(payload) },
      update: { value: JSON.stringify(payload) },
    });
    res.status(201).json({ patient: payload });
  }),
);

doctorRegistryRouter.post(
  '/doctor-registry/accounts',
  requireAuth,
  requireRole('ADMIN'),
  validate(accountSchema),
  asyncHandler(async (req, res) => {
    const { password: rawPassword, ...rest } = req.body as z.infer<typeof accountSchema>;
    const passwordHash = isPasswordHash(rawPassword) ? rawPassword : await hashPassword(rawPassword);
    const payload = {
      ...rest,
      passwordHash,
      role: 'doctor',
      approvedAt: rest.approvedAt || new Date().toISOString(),
    };
    await prisma.platformSetting.upsert({
      where: { key: `${ACC_PREFIX}${rest.id}` },
      create: { key: `${ACC_PREFIX}${rest.id}`, value: JSON.stringify(payload) },
      update: { value: JSON.stringify(payload) },
    });

    if (rest.applicationId) {
      const appKey = `${APP_PREFIX}${rest.applicationId}`;
      const existingApp = await prisma.platformSetting.findUnique({ where: { key: appKey } });
      if (existingApp) {
        const parsed = parseJson<Record<string, unknown>>(existingApp.value);
        if (parsed) {
          await prisma.platformSetting.update({
            where: { key: appKey },
            data: {
              value: JSON.stringify({
                ...parsed,
                status: 'approved',
                doctorId: rest.id,
                approvedAt: payload.approvedAt,
              }),
            },
          });
        }
      }
    }

    await audit({
      req,
      actorId: req.user?.id,
      actorRole: 'ADMIN',
      action: 'DOCTOR_REGISTRY_APPROVED',
      entityType: 'PlatformSetting',
      entityId: rest.id,
    });

    res.status(201).json({ doctor: toPublicDoctor(payload) });
  }),
);

doctorRegistryRouter.post(
  '/doctor-registry/applications/:id/reject',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const appKey = `${APP_PREFIX}${req.params.id}`;
    const existing = await prisma.platformSetting.findUnique({ where: { key: appKey } });
    if (existing) {
      const parsed = parseJson<Record<string, unknown>>(existing.value);
      if (parsed) {
        await prisma.platformSetting.update({
          where: { key: appKey },
          data: {
            value: JSON.stringify({
              ...parsed,
              status: 'rejected',
              rejectedAt: new Date().toISOString(),
            }),
          },
        });
      }
    }
    await audit({
      req,
      actorId: req.user?.id,
      actorRole: 'ADMIN',
      action: 'DOCTOR_REGISTRY_REJECTED',
      entityType: 'PlatformSetting',
      entityId: req.params.id,
    });
    res.json({ ok: true });
  }),
);

doctorRegistryRouter.post(
  '/doctor-registry/login',
  authLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const startedAt = performance.now();
    const { identifier, password } = req.body as z.infer<typeof loginSchema>;
    const normalized = identifier.trim().toLowerCase();

    const accountRows = await prisma.platformSetting.findMany({
      where: { key: { startsWith: ACC_PREFIX } },
    });
    const matchedEntry = accountRows
      .map((row) => ({ key: row.key, account: parseJson<Record<string, unknown>>(row.value) }))
      .find(({ account }) => (
        account && (
          String(account.email || '').trim().toLowerCase() === normalized
          || String(account.id || '').trim().toLowerCase() === normalized
          || String(account.regNo || '').trim().toLowerCase() === normalized
        )
      ));

    const existingUser = matchedEntry?.account
      ? await prisma.user.findUnique({ where: { email: normalizeRegistryEmail(String(matchedEntry.account.email || '')) }, include: { doctor: true } })
      : null;
    const { valid, needsUpgrade } = existingUser
      ? { valid: await verifyPasswordConstantTime(password, existingUser.passwordHash), needsUpgrade: false }
      : await verifyRegistrySecret(password, matchedEntry?.account ?? null);

    if (!matchedEntry?.account || !valid) {
      await ensureMinimumDuration(startedAt);
      res.status(401).json({
        status: 'invalid_credentials',
        message: GENERIC_LOGIN_ERROR,
      });
      return;
    }

    const matched = matchedEntry.account;
    const email = normalizeRegistryEmail(String(matched.email || ''));
    if (existingUser) {
      if (existingUser.deletedAt || existingUser.role !== 'DOCTOR' || !existingUser.doctor?.verified || existingUser.doctor.status !== 'VERIFIED') {
        throw new ForbiddenError('Clinician access requires admin approval.');
      }
      if (!await verifyPasswordConstantTime(password, existingUser.passwordHash)) {
        await ensureMinimumDuration(startedAt);
        res.status(401).json({ status: 'invalid_credentials', message: GENERIC_LOGIN_ERROR });
        return;
      }
    } else if (!matched.approvedAt) {
      throw new ForbiddenError('Clinician access requires admin approval.');
    }
    if (needsUpgrade) {
      const { password: _legacyPassword, ...rest } = matched;
      await prisma.platformSetting.update({
        where: { key: matchedEntry.key },
        data: {
          value: JSON.stringify({
            ...rest,
            passwordHash: await hashPassword(password),
          }),
        },
      });
    }

    const pKey = profileLookupKey(String(matched.email || ''), String(matched.name || ''));
    const profileRow = pKey ? await prisma.platformSetting.findUnique({ where: { key: pKey } }) : null;
    const profileOverride = profileRow ? parseJson<Record<string, unknown>>(profileRow.value) : null;
    const merged = profileOverride
      ? { ...matched, ...profileOverride, id: matched.id, email: matched.email }
      : matched;
    const passwordHash = existingUser?.passwordHash || await hashPassword(password);
    const parsedLanguages = Array.isArray(matched.languages)
      ? matched.languages.map((item) => String(item).trim()).filter(Boolean)
      : String(matched.languages || 'English')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
    const user = existingUser || await prisma.user.upsert({
      where: { email }, update: {},
      create: { email, name: String(matched.name), role: 'DOCTOR', passwordHash,
        doctor: { create: {
          slug: `registry-${String(matched.id).toLowerCase()}`,
          title: String(matched.specialty || 'Clinician'), gender: 'UNSPECIFIED',
          bio: '', approach: '', experienceYears: Math.max(0, parseInt(String(matched.experience || 0), 10) || 0),
          languages: JSON.stringify(parsedLanguages.length ? parsedLanguages : ['English']),
          feePaise: Math.max(0, Math.round(Number(matched.videoFee || matched.fee || 599) * 100)),
          city: String(matched.city || 'Chennai'), verified: true, status: 'VERIFIED', isDemo: false,
        } },
      }, include: { doctor: true },
    });
    if (user.deletedAt || user.role !== 'DOCTOR' || !user.doctor?.verified || user.doctor.status !== 'VERIFIED'
      || !await verifyPasswordConstantTime(password, user.passwordHash)) {
      throw new ForbiddenError('This account could not be verified for clinician access.');
    }
    await createSession(req, res, user.id);
    res.json({
      status: 'ok',
      account: {
        ...toPublicDoctor(merged),
        email: matched.email,
      },
    });
  }),
);

function profileLookupKey(email?: string, name?: string) {
  const cleanEmail = normalizeRegistryEmail(email || '');
  if (cleanEmail) return `${PROFILE_PREFIX}${cleanEmail}`;
  const cleanName = String(name || '').trim().toLowerCase().replace(/\s+/g, '-');
  return cleanName ? `${PROFILE_PREFIX}name:${cleanName}` : '';
}

doctorRegistryRouter.get(
  '/doctor-registry/profile',
  asyncHandler(async (req, res) => {
    const email = normalizeRegistryEmail(String(req.query.email || ''));
    const name = String(req.query.name || '').trim();
    const key = profileLookupKey(email, name);
    if (!key) {
      res.json({ profile: null });
      return;
    }
    const row = await prisma.platformSetting.findUnique({ where: { key } });
    const parsed = row ? parseJson<Record<string, unknown>>(row.value) : null;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ profile: parsed });
  }),
);

doctorRegistryRouter.post(
  '/doctor-registry/profile',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  validate(doctorProfileUpdateSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof doctorProfileUpdateSchema>;
    const normalizedEmail = normalizeRegistryEmail(input.email || (req.user!.role === 'DOCTOR' ? req.user!.email : ''));
    if (!normalizedEmail || (req.user!.role === 'DOCTOR' && normalizedEmail !== normalizeRegistryEmail(req.user!.email))) {
      throw new ForbiddenError('You can only update your own clinician profile.');
    }
    const accountRows = await prisma.platformSetting.findMany({
      where: { key: { startsWith: ACC_PREFIX } },
    });
    // An ID is metadata, never an alternative authorization key to the email.
    if (input.id && accountRows.some(row => {
      const account = parseJson<Record<string, unknown>>(row.value);
      return account && String(account.id || '') === input.id
        && normalizeRegistryEmail(String(account.email || '')) !== normalizedEmail;
    })) {
      throw new ForbiddenError('The clinician ID does not match this profile.');
    }
    const key = profileLookupKey(normalizedEmail, input.name);
    const updatedAt = new Date().toISOString();
    const profilePayload = {
      ...input,
      email: normalizedEmail || input.email || '',
      clinicName: input.clinicName || input.clinic || 'Nayacura Partner Clinic',
      clinic: input.clinic || input.clinicName || 'Nayacura Partner Clinic',
      updatedAt,
    };

    if (key) {
      await prisma.platformSetting.upsert({
        where: { key },
        create: { key, value: JSON.stringify(profilePayload) },
        update: { value: JSON.stringify(profilePayload) },
      });
    }

    for (const row of accountRows) {
      const account = parseJson<Record<string, unknown>>(row.value);
      if (!account) continue;
      const matchesEmail = normalizedEmail && normalizeRegistryEmail(String(account.email || '')) === normalizedEmail;
      if (matchesEmail) {
        const merged = {
          ...account,
          name: input.name,
          regNo: input.regNo ?? account.regNo,
          council: input.council ?? account.council,
          specialty: input.specialty ?? account.specialty,
          qualifications: input.qualifications ?? account.qualifications,
          experience: input.experience ?? account.experience,
          languages: input.languages ?? account.languages,
          city: input.city ?? account.city,
          clinicName: profilePayload.clinicName,
          phone: input.phone ?? account.phone,
          about: input.about ?? account.about,
          fee: input.fee ?? account.fee,
          videoFee: input.videoFee ?? account.videoFee,
          photoUrl: input.photoUrl !== undefined ? input.photoUrl : account.photoUrl,
          updatedAt,
        };
        await prisma.platformSetting.update({
          where: { key: row.key },
          data: { value: JSON.stringify(merged) },
        });
      }
    }

    res.json({ ok: true, profile: profilePayload });
  }),
);

doctorRegistryRouter.post(
  '/doctor-registry/change-password',
  authLimiter,
  validate(doctorChangePasswordSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof doctorChangePasswordSchema>;
    const normalizedEmail = normalizeRegistryEmail(input.email);

    const accountRows = await prisma.platformSetting.findMany({
      where: { key: { startsWith: ACC_PREFIX } },
    });
    const matchedRow = accountRows.find((row) => {
      const item = parseJson<Record<string, unknown>>(row.value);
      if (!item) return false;
      const sameEmail = normalizeRegistryEmail(String(item.email || '')) === normalizedEmail;
      return sameEmail && (!input.id || String(item.id || '') === input.id);
    });

    if (matchedRow) {
      const existing = parseJson<Record<string, unknown>>(matchedRow.value) || {};
      const coreAccount = await prisma.user.findUnique({ where: { email: normalizedEmail } });
      const valid = coreAccount
        ? !coreAccount.deletedAt && coreAccount.role === 'DOCTOR' && await verifyPasswordConstantTime(String(input.currentPassword || ''), coreAccount.passwordHash)
        : (await verifyRegistrySecret(String(input.currentPassword || ''), existing)).valid;
      if (!valid) {
        res.status(400).json({
          code: 'INVALID_CURRENT_PASSWORD',
          message: 'Current password is incorrect.',
        });
        return;
      }
      const { password: _legacyPassword, ...rest } = existing;
      const passwordHash = await hashPassword(input.newPassword);
      const update = {
        where: { key: matchedRow.key },
        data: {
          value: JSON.stringify({
            ...rest,
            passwordHash,
            passwordUpdatedAt: new Date().toISOString(),
          }),
        },
      };
      if (coreAccount) {
        await prisma.$transaction(async tx => {
          await tx.platformSetting.update(update);
          await tx.user.update({ where: { id: coreAccount.id }, data: { passwordHash } });
          const now = new Date();
          await tx.session.updateMany({ where: { userId: coreAccount.id, revokedAt: null }, data: { revokedAt: now } });
          await tx.passwordResetToken.updateMany({ where: { userId: coreAccount.id, usedAt: null }, data: { usedAt: now } });
        });
      } else {
        await prisma.platformSetting.update(update);
      }
      res.json({ ok: true, message: 'Password updated successfully.' });
      return;
    }

    res.status(400).json({
      code: 'INVALID_CURRENT_PASSWORD',
      message: 'Current password is incorrect.',
    });
  }),
);

const RESET_TOKEN_PREFIX = 'registry-reset:';

type RegistryResetTarget = {
  accountKey: string;
  email: string;
  role: 'doctor' | 'patient';
};

export async function findRegistryAccountByEmail(email: string): Promise<RegistryResetTarget | null> {
  const normalized = email.trim().toLowerCase();
  const [doctorRows, patientRows] = await Promise.all([
    prisma.platformSetting.findMany({ where: { key: { startsWith: ACC_PREFIX } } }),
    prisma.platformSetting.findMany({ where: { key: { startsWith: PATIENT_ACC_PREFIX } } }),
  ]);

  for (const row of doctorRows) {
    const parsed = parseJson<Record<string, unknown>>(row.value);
    if (String(parsed?.email || '').trim().toLowerCase() === normalized) {
      return { accountKey: row.key, email: normalized, role: 'doctor' };
    }
  }
  for (const row of patientRows) {
    const parsed = parseJson<Record<string, unknown>>(row.value);
    if (String(parsed?.email || '').trim().toLowerCase() === normalized) {
      return { accountKey: row.key, email: normalized, role: 'patient' };
    }
  }
  return null;
}

export async function createRegistryPasswordResetToken(
  target: RegistryResetTarget,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await prisma.platformSetting.upsert({
    where: { key: `${RESET_TOKEN_PREFIX}${tokenHash}` },
    create: {
      key: `${RESET_TOKEN_PREFIX}${tokenHash}`,
      value: JSON.stringify({
        ...target,
        expiresAt: expiresAt.toISOString(),
        createdAt: new Date().toISOString(),
      }),
    },
    update: {
      value: JSON.stringify({
        ...target,
        expiresAt: expiresAt.toISOString(),
        createdAt: new Date().toISOString(),
      }),
    },
  });
}

export async function consumeRegistryPasswordResetToken(
  tokenHash: string,
  passwordHash: string,
): Promise<RegistryResetTarget | null> {
  const tokenKey = `${RESET_TOKEN_PREFIX}${tokenHash}`;
  const tokenRow = await prisma.platformSetting.findUnique({ where: { key: tokenKey } });
  if (!tokenRow) return null;
  const tokenData = parseJson<RegistryResetTarget & { expiresAt?: string }>(tokenRow.value);
  if (!tokenData?.accountKey || !tokenData.expiresAt || new Date(tokenData.expiresAt) <= new Date()) {
    await prisma.platformSetting.deleteMany({ where: { key: tokenKey } });
    return null;
  }

  const accountRow = await prisma.platformSetting.findUnique({ where: { key: tokenData.accountKey } });
  if (!accountRow) {
    await prisma.platformSetting.deleteMany({ where: { key: tokenKey } });
    return null;
  }
  const account = parseJson<Record<string, unknown>>(accountRow.value);
  if (!account) return null;

  const updated: Record<string, unknown> = {
    ...account,
    passwordHash,
    passwordUpdatedAt: new Date().toISOString(),
  };
  delete updated.password;

  await prisma.$transaction([
    prisma.platformSetting.update({
      where: { key: tokenData.accountKey },
      data: { value: JSON.stringify(updated) },
    }),
    prisma.platformSetting.delete({ where: { key: tokenKey } }),
  ]);

  return { accountKey: tokenData.accountKey, email: tokenData.email, role: tokenData.role };
}
