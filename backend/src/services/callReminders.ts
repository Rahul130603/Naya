import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { logger } from '../utils/logger';
import { sendDoctorNewBookingEmail, sendPreCallReminderEmail } from './mailer';
import { formatWhen, sendDirectNotification } from './messaging';

const REMINDER_KEY_PREFIX = 'reminder-10m:';
const REMINDER_WINDOW_MS = 11 * 60 * 1000; // Catch bookings starting within ~10 min (+1 min poll buffer)
const POLL_INTERVAL_MS = 60 * 1000;
const DOCTOR_ACC_PREFIX = 'doctor-registry:acc:';
const DOCTOR_APP_PREFIX = 'doctor-registry:app:';

/**
 * Matches the frontend `roomCodeFor(doctorName)` helper in `src/lib/videoRoom.js`
 * so reminder emails/SMS show the exact room code used by both dashboards.
 */
export function roomCodeForDoctor(doctorName = ''): string {
  const name = String(doctorName || '').trim();
  if (!name || /arvind/i.test(name)) return 'NC-ROOM-9410';
  const slug = name
    .replace(/^dr\.?\s*/i, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase();
  return slug ? `NC-ROOM-${slug.slice(0, 10)}` : 'NC-ROOM-9410';
}

const normalizeDoctorKey = (value = '') =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^dr\.?\s+/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export type DoctorContact = {
  name: string;
  email: string | null;
  phone: string | null;
};

/**
 * Looks up the chosen doctor's contact details across both `prisma.user`
 * and the shared `PlatformSetting` clinician registry.
 */
export async function findDoctorContactByName(doctorName: string): Promise<DoctorContact | null> {
  const target = normalizeDoctorKey(doctorName);
  if (!target) return null;

  const [users, accRows, appRows] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'DOCTOR', deletedAt: null },
      select: { name: true, email: true },
    }),
    prisma.platformSetting.findMany({ where: { key: { startsWith: DOCTOR_ACC_PREFIX } } }),
    prisma.platformSetting.findMany({ where: { key: { startsWith: DOCTOR_APP_PREFIX } } }),
  ]);

  const matchedUser = users.find((u) => normalizeDoctorKey(u.name) === target);
  if (matchedUser) {
    return {
      name: matchedUser.name,
      email: matchedUser.email || null,
      phone: null,
    };
  }

  for (const row of accRows) {
    const parsed = parseJson<Record<string, unknown>>(row.value);
    if (parsed && normalizeDoctorKey(String(parsed.name || '')) === target) {
      return {
        name: String(parsed.name || doctorName),
        email: typeof parsed.email === 'string' && parsed.email.trim() ? parsed.email.trim() : null,
        phone: typeof parsed.phone === 'string' && parsed.phone.trim() ? parsed.phone.trim() : null,
      };
    }
  }

  for (const row of appRows) {
    const parsed = parseJson<Record<string, unknown>>(row.value);
    if (parsed && normalizeDoctorKey(String(parsed.name || '')) === target) {
      return {
        name: String(parsed.name || doctorName),
        email: typeof parsed.email === 'string' && parsed.email.trim() ? parsed.email.trim() : null,
        phone: typeof parsed.phone === 'string' && parsed.phone.trim() ? parsed.phone.trim() : null,
      };
    }
  }

  return null;
}

/**
 * Immediately notifies the chosen doctor (Email + SMS + WhatsApp where available)
 * when a patient creates a new booking request.
 */
export async function notifyDoctorOfNewBooking(input: {
  reference: string;
  doctorName: string;
  patientName: string;
  when: string;
  mode: 'IN_PERSON' | 'ONLINE';
}): Promise<{ found: boolean; emailSent: boolean; smsSent: boolean; whatsappSent: boolean }> {
  const doctor = await findDoctorContactByName(input.doctorName);
  if (!doctor) {
    logger.warn('doctor_booking_notify.contact_not_found', {
      reference: input.reference,
      doctorName: input.doctorName,
    });
    return { found: false, emailSent: false, smsSent: false, whatsappSent: false };
  }

  const roomCode = roomCodeForDoctor(input.doctorName);
  const dashboardUrl = `${env.APP_URL}/doctor-dashboard`;

  const [emailRes, msgRes] = await Promise.all([
    doctor.email
      ? sendDoctorNewBookingEmail({
          to: doctor.email,
          doctorName: doctor.name,
          patientName: input.patientName,
          reference: input.reference,
          when: input.when,
          mode: input.mode,
          roomCode,
          dashboardUrl,
        }).catch(() => ({ delivered: false as const }))
      : Promise.resolve({ delivered: false as const }),
    doctor.phone
      ? sendDirectNotification({
          to: doctor.phone,
          smsBody: `Nayacura: New booking ${input.reference} with ${input.patientName} at ${input.when}. ${input.mode === 'ONLINE' ? `Room #${roomCode}. ` : ''}Open: ${dashboardUrl}`,
          whatsappBody: `*Nayacura — New Booking Assigned*\nRef: ${input.reference}\nPatient: ${input.patientName}\nWhen: ${input.when}\nMode: ${input.mode === 'ONLINE' ? `Video Call (#${roomCode})` : 'In-Clinic'}\nDashboard: ${dashboardUrl}`,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);

  logger.info('doctor_booking_notify.dispatched', {
    reference: input.reference,
    doctorName: doctor.name,
    emailSent: Boolean(emailRes?.delivered),
    smsSent: Boolean(msgRes?.sms?.delivered),
    whatsappSent: Boolean(msgRes?.whatsapp?.delivered),
  });

  return {
    found: true,
    emailSent: Boolean(emailRes?.delivered),
    smsSent: Boolean(msgRes?.sms?.delivered),
    whatsappSent: Boolean(msgRes?.whatsapp?.delivered),
  };
}

/**
 * Checks if a 10-minute reminder has already been sent for `reference`;
 * if not, atomically claims it in `PlatformSetting` to prevent duplicates
 * across ticks or restarts.
 */
async function claimReminderSlot(reference: string): Promise<boolean> {
  const key = `${REMINDER_KEY_PREFIX}${reference}`;
  const existing = await prisma.platformSetting.findUnique({ where: { key } });
  if (existing) return false;
  try {
    await prisma.platformSetting.create({
      data: { key, value: JSON.stringify({ sentAt: new Date().toISOString() }) },
    });
    return true;
  } catch {
    return false;
  }
}

async function sendPairReminder(input: {
  reference: string;
  doctorName: string;
  doctorEmail: string | null;
  doctorPhone: string | null;
  patientName: string;
  patientEmail: string | null;
  patientPhone: string | null;
  when: string;
  roomCode: string;
}) {
  const doctorJoinUrl = `${env.APP_URL}/doctor-dashboard`;
  const patientJoinUrl = `${env.APP_URL}/patient-dashboard`;

  const jobs: Promise<unknown>[] = [];

  if (input.doctorEmail) {
    jobs.push(
      sendPreCallReminderEmail({
        to: input.doctorEmail,
        recipientName: input.doctorName,
        recipientRole: 'doctor',
        otherPartyName: input.patientName,
        reference: input.reference,
        when: input.when,
        roomCode: input.roomCode,
        joinUrl: doctorJoinUrl,
      }).catch(() => undefined),
    );
  }
  if (input.doctorPhone) {
    jobs.push(
      sendDirectNotification({
        to: input.doctorPhone,
        smsBody: `Nayacura Reminder: Call with ${input.patientName} starts in 10 mins (${input.when}). Room #${input.roomCode}. Join: ${doctorJoinUrl}`,
      }).catch(() => undefined),
    );
  }
  if (input.patientEmail) {
    jobs.push(
      sendPreCallReminderEmail({
        to: input.patientEmail,
        recipientName: input.patientName,
        recipientRole: 'patient',
        otherPartyName: input.doctorName,
        reference: input.reference,
        when: input.when,
        roomCode: input.roomCode,
        joinUrl: patientJoinUrl,
      }).catch(() => undefined),
    );
  }
  if (input.patientPhone) {
    jobs.push(
      sendDirectNotification({
        to: input.patientPhone,
        smsBody: `Nayacura Reminder: Your private video call with ${input.doctorName} starts in 10 mins (${input.when}). Room #${input.roomCode}. Join: ${patientJoinUrl}`,
      }).catch(() => undefined),
    );
  }

  await Promise.all(jobs);
  logger.info('call_reminder_10m.sent', {
    reference: input.reference,
    roomCode: input.roomCode,
    doctorNotified: Boolean(input.doctorEmail || input.doctorPhone),
    patientNotified: Boolean(input.patientEmail || input.patientPhone),
  });
}

/**
 * Scans upcoming online consultations (both `BOOKING_REQUEST` activity rows
 * and confirmed `Appointment` rows) starting within the next ~10 minutes and
 * dispatches one-time reminders to both the doctor and the patient.
 */
export async function processDueCallReminders(now = new Date()): Promise<number> {
  const windowStart = new Date(now.getTime() - 60 * 1000);
  const windowEnd = new Date(now.getTime() + REMINDER_WINDOW_MS);
  let sentCount = 0;

  // 1. Website BOOKING_REQUEST records
  const activityRows = await prisma.patientActivity.findMany({
    where: { type: 'BOOKING_REQUEST' },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  for (const row of activityRows) {
    const detail = (row.detail && typeof row.detail === 'object' ? row.detail : {}) as Record<string, unknown>;
    const startAtRaw = typeof detail.startAt === 'string' ? detail.startAt : null;
    if (!startAtRaw) continue;
    const startAt = new Date(startAtRaw);
    if (Number.isNaN(startAt.getTime()) || startAt < windowStart || startAt > windowEnd) continue;

    const claimed = await claimReminderSlot(row.reference);
    if (!claimed) continue;

    const doctorName = typeof detail.doctorName === 'string' ? detail.doctorName : 'Doctor';
    const doctor = await findDoctorContactByName(doctorName);
    const when = typeof detail.when === 'string' && detail.when ? detail.when : formatWhen(startAt.toISOString());

    await sendPairReminder({
      reference: row.reference,
      doctorName: doctor?.name || doctorName,
      doctorEmail: doctor?.email ?? null,
      doctorPhone: doctor?.phone ?? null,
      patientName: row.patientName || 'Patient',
      patientEmail: row.email || null,
      patientPhone: row.phone || null,
      when,
      roomCode: roomCodeForDoctor(doctorName),
    });
    sentCount += 1;
  }

  // 2. Confirmed portal Appointment records
  const appointments = await prisma.appointment.findMany({
    where: {
      status: 'CONFIRMED',
      startAt: { gte: windowStart, lte: windowEnd },
    },
    include: {
      doctor: { include: { user: { select: { name: true, email: true } } } },
      patient: { include: { user: { select: { name: true, email: true } } } },
      consultation: { select: { roomName: true } },
    },
    take: 100,
  });

  for (const appt of appointments) {
    const claimed = await claimReminderSlot(`appt-${appt.id}`);
    if (!claimed) continue;

    const roomCode = appt.consultation?.roomName || roomCodeForDoctor(appt.doctor.user.name);
    await sendPairReminder({
      reference: appt.id,
      doctorName: appt.doctor.user.name,
      doctorEmail: appt.doctor.user.email || null,
      doctorPhone: null,
      patientName: appt.patient.user.name,
      patientEmail: appt.patient.user.email || null,
      patientPhone: null,
      when: formatWhen(appt.startAt.toISOString(), appt.timezone || 'Asia/Kolkata'),
      roomCode,
    });
    sentCount += 1;
  }

  return sentCount;
}

export function startCallReminderScheduler(): () => void {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    void processDueCallReminders()
      .catch((error) => {
        logger.warn('call_reminder_10m.tick_failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        running = false;
      });
  };

  const timer = setInterval(tick, POLL_INTERVAL_MS);
  timer.unref?.();
  logger.info('call_reminder_10m.scheduler_started', { intervalMs: POLL_INTERVAL_MS });
  return () => clearInterval(timer);
}
