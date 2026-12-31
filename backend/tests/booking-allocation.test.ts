import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  txQueue: Promise.resolve(),
  appointments: [] as Array<{
    id: string;
    bookingId: string;
    doctorId: string;
    patientId: string;
    mode: string;
    status: string;
    startAt: Date;
    endAt: Date;
    holdExpiresAt: Date | null;
  }>,
}));

vi.mock('../src/config/prisma', () => {
  const prisma = {
    doctorProfile: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    patientProfile: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    doctorAvailability: {
      findMany: vi.fn(),
    },
    appointment: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    patientActivity: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    payment: {
      update: vi.fn(),
    },
    notification: {
      create: vi.fn(),
    },
    session: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  return { prisma };
});

vi.mock('../src/utils/audit', () => ({ audit: vi.fn(async () => undefined) }));
vi.mock('../src/services/mailer', () => ({
  sendBookingConfirmation: vi.fn(async () => ({ delivered: true })),
  sendBookingCancellation: vi.fn(async () => ({ delivered: true })),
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
  formatWhen: vi.fn(() => 'mock-when'),
  sendBookingNotifications: vi.fn(async () => ({ sms: 'sent', whatsapp: 'sent' })),
}));
vi.mock('../src/services/payments', () => ({
  createPaymentOrder: vi.fn(async () => ({
    provider: 'DEMO',
    providerOrderId: 'order_synthetic_1',
    keyId: null,
    mode: 'demo',
  })),
  verifyRazorpaySignature: vi.fn(() => false),
  fetchAndValidateRazorpayPayment: vi.fn(),
}));
vi.mock('../src/services/activity', () => ({
  recordActivity: vi.fn(async () => undefined),
}));

import { prisma } from '../src/config/prisma';
import { bookingRequestsRouter } from '../src/routes/bookingRequests';
import { doctorsRouter } from '../src/routes/doctors';
import { appointmentsRouter } from '../src/routes/appointments';
import { validateBookingSlot, getAvailability } from '../src/services/slots';
import { sendBookingConfirmation } from '../src/services/mailer';
import { sendBookingNotifications } from '../src/services/messaging';
import { notifyDoctorOfNewBooking } from '../src/services/callReminders';
import { createPaymentOrder } from '../src/services/payments';
import { errorHandler } from '../src/utils/http';

function buildApp() {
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
  server.use('/api/doctors', doctorsRouter);
  server.use('/api/appointments', appointmentsRouter);
  server.use(errorHandler);
  return server;
}

function nextWeekdayIso(timezone: string, targetWeekdayLuxon: number, hour: number, minute = 0) {
  let dt = DateTime.now().setZone(timezone).plus({ days: 2 }).startOf('day');
  while (dt.weekday !== targetWeekdayLuxon) {
    dt = dt.plus({ days: 1 });
  }
  return dt.set({ hour, minute, second: 0, millisecond: 0 });
}

function makeDoctor(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'doc_synthetic_1',
    userId: 'user_doc_1',
    slug: 'dr-synthetic-one',
    title: 'Consultant',
    gender: 'FEMALE',
    experienceYears: 8,
    languages: JSON.stringify(['English']),
    feePaise: 150000,
    followUpFeePaise: null,
    onlineEnabled: true,
    inPersonEnabled: true,
    city: 'Chennai',
    timezone: 'Asia/Kolkata',
    verified: true,
    status: 'VERIFIED',
    isDemo: false,
    user: { id: 'user_doc_1', name: 'Dr. Synthetic One', email: 'doc@synthetic.test' },
    availabilities: [
      {
        id: 'avail_1',
        doctorId: 'doc_synthetic_1',
        weekday: 2, // Tuesday (Luxon 2 % 7 = 2)
        startMinute: 9 * 60,
        endMinute: 12 * 60,
        mode: 'ONLINE',
        slotMinutes: 30,
        active: true,
      },
    ],
    clinics: [],
    specializations: [],
    ...overrides,
  };
}

function makeAppointmentRecord(input: {
  id: string;
  bookingId: string;
  doctorId: string;
  patientId: string;
  mode: string;
  status: string;
  startAt: Date;
  endAt: Date;
  holdExpiresAt: Date | null;
}) {
  const doctor = makeDoctor();
  return {
    ...input,
    timezone: 'Asia/Kolkata',
    reason: null,
    feePaise: 150000,
    taxPaise: 27000,
    totalPaise: 177000,
    videoRoomName: 'nayacura-test-room',
    cancelledAt: null,
    cancellationReason: null,
    rescheduledFromId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    patient: {
      id: input.patientId,
      userId: `user_${input.patientId}`,
      phone: '+919000000001',
      preferredLanguage: 'en',
      communicationPreference: 'EMAIL',
      user: { id: `user_${input.patientId}`, name: `Synthetic ${input.patientId}`, email: `${input.patientId}@synthetic.test` },
    },
    doctor: {
      ...doctor,
      user: doctor.user,
      specializations: [],
      clinics: [],
    },
    clinic: null,
    service: null,
    payment: {
      id: `pay_${input.id}`,
      appointmentId: input.id,
      amountPaise: 150000,
      taxPaise: 27000,
      totalPaise: 177000,
      currency: 'INR',
      status: 'CREATED',
      provider: 'DEMO',
      providerOrderId: 'order_synthetic_1',
      providerPaymentId: null,
      providerSignature: null,
      paidAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    consultation: null,
    statusHistory: [],
    clinicalNotes: [],
    prescriptions: [],
    documents: [],
    review: null,
  };
}

describe('Booking availability, identity, timezone, stale slots, and allocation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockState.appointments = [];
    mockState.txQueue = Promise.resolve();

    vi.mocked(prisma.doctorProfile.findFirst).mockResolvedValue(makeDoctor() as never);
    vi.mocked(prisma.doctorAvailability.findMany).mockResolvedValue(makeDoctor().availabilities as never);
    vi.mocked(prisma.appointment.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.appointment.updateMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(prisma.patientProfile.findUnique).mockImplementation((async (args: { where: { userId: string } }) => ({
      id: `pat_${args.where.userId}`,
      userId: args.where.userId,
      preferredLanguage: 'en',
      communicationPreference: 'EMAIL',
    })) as never);
    vi.mocked(prisma.patientProfile.update).mockResolvedValue({} as never);
    vi.mocked(prisma.payment.update).mockResolvedValue({} as never);
    vi.mocked(prisma.notification.create).mockResolvedValue({} as never);
    vi.mocked(createPaymentOrder).mockResolvedValue({
      provider: 'DEMO',
      providerOrderId: 'order_synthetic_1',
      keyId: null,
      mode: 'demo',
    } as never);
  });

  describe('Public POST /api/booking-requests (fail-closed)', () => {
    const futureSlot = nextWeekdayIso('Asia/Kolkata', 2, 10, 0).toISO() as string;
    const basePayload = {
      fullName: 'Synthetic Patient',
      email: 'synthetic@example.test',
      phone: '+91 90000 00001',
      doctorName: 'Dr. Synthetic One',
      mode: 'ONLINE',
      startAt: futureSlot,
      consent: true,
    };

    it('fails closed with 503 and creates zero records or notifications', async () => {
      const res = await request(buildApp()).post('/api/booking-requests').send(basePayload).expect(503);
      expect(res.body.code).toBe('BOOKING_SCHEDULE_UNAVAILABLE');
      expect(res.body.reference).toBeUndefined();
      expect(prisma.patientActivity.create).not.toHaveBeenCalled();
      expect(sendBookingConfirmation).not.toHaveBeenCalled();
      expect(sendBookingNotifications).not.toHaveBeenCalled();
      expect(notifyDoctorOfNewBooking).not.toHaveBeenCalled();
    });

    it('fails closed when startAt is missing (missing schedule)', async () => {
      const { startAt: _omit, ...noSlot } = basePayload;
      const res = await request(buildApp()).post('/api/booking-requests').send(noSlot).expect(503);
      expect(res.body.code).toBe('BOOKING_SCHEDULE_UNAVAILABLE');
      expect(prisma.patientActivity.create).not.toHaveBeenCalled();
    });

    it('rejects stale/past and invalid startAt values with 422', async () => {
      const past = DateTime.now().minus({ hours: 3 }).toISO();
      await request(buildApp()).post('/api/booking-requests').send({ ...basePayload, startAt: past }).expect(422);
      await request(buildApp()).post('/api/booking-requests').send({ ...basePayload, startAt: 'not-a-date' }).expect(422);
      expect(prisma.patientActivity.create).not.toHaveBeenCalled();
    });

    it('rejects invalid phone numbers before allocation', async () => {
      await request(buildApp()).post('/api/booking-requests').send({ ...basePayload, phone: '1234567' }).expect(422);
      expect(prisma.patientActivity.create).not.toHaveBeenCalled();
    });

    it('fails closed for simultaneous requests from two synthetic users', async () => {
      const app = buildApp();
      const [a, b] = await Promise.all([
        request(app).post('/api/booking-requests').send({ ...basePayload, fullName: 'Synthetic A' }),
        request(app).post('/api/booking-requests').send({ ...basePayload, fullName: 'Synthetic B' }),
      ]);
      expect(a.status).toBe(503);
      expect(b.status).toBe(503);
      expect(prisma.patientActivity.create).not.toHaveBeenCalled();
    });
  });

  describe('Server-authoritative availability & timezone validation (slots.ts + /api/doctors/:slug/availability)', () => {
    it('returns 404 for unknown or unverified providers', async () => {
      vi.mocked(prisma.doctorProfile.findFirst).mockResolvedValueOnce(null);
      await request(buildApp()).get('/api/doctors/missing-doc/availability?mode=ONLINE').expect(404);
    });

    it('returns empty days when schedule is missing (no invented fallback slots)', async () => {
      vi.mocked(prisma.doctorProfile.findFirst).mockResolvedValueOnce(makeDoctor({ availabilities: [] }) as never);
      const res = await request(buildApp()).get('/api/doctors/dr-synthetic-one/availability?mode=ONLINE&days=14').expect(200);
      expect(res.body.days).toEqual([]);
      expect(res.body.timezone).toBe('Asia/Kolkata');
    });

    it('rejects disabled consultation mode with 422', async () => {
      vi.mocked(prisma.doctorProfile.findFirst).mockResolvedValueOnce(makeDoctor({ inPersonEnabled: false }) as never);
      await request(buildApp()).get('/api/doctors/dr-synthetic-one/availability?mode=IN_PERSON').expect(422);
    });

    it('enforces doctor timezone conversion, grid alignment, mode, lead time, and 90-day horizon', async () => {
      const validIst = nextWeekdayIso('Asia/Kolkata', 2, 10, 0);
      const sameInstantUtc = validIst.toUTC();

      // Exact same instant sent in UTC offset passes for Asia/Kolkata doctor
      const ok = await validateBookingSlot({
        doctorId: 'doc_synthetic_1',
        timezone: 'Asia/Kolkata',
        startAt: sameInstantUtc.toISO() as string,
        mode: 'ONLINE',
      });
      expect(ok.valid).toBe(true);
      if (ok.valid) {
        expect(ok.startAt.toISOString()).toBe(sameInstantUtc.toISO());
      }

      // 10:00 UTC is 15:30 IST — outside 09:00–12:00 IST window
      const wrongTzInstant = validIst.toUTC().set({ hour: 10, minute: 0 });
      const badTz = await validateBookingSlot({
        doctorId: 'doc_synthetic_1',
        timezone: 'Asia/Kolkata',
        startAt: wrongTzInstant.toISO() as string,
        mode: 'ONLINE',
      });
      expect(badTz.valid).toBe(false);

      // Misaligned minute (10:15 on 30-min grid)
      const misaligned = await validateBookingSlot({
        doctorId: 'doc_synthetic_1',
        timezone: 'Asia/Kolkata',
        startAt: validIst.set({ minute: 15 }).toISO() as string,
        mode: 'ONLINE',
      });
      expect(misaligned.valid).toBe(false);

      // Wrong mode (IN_PERSON requested for ONLINE-only window)
      const badMode = await validateBookingSlot({
        doctorId: 'doc_synthetic_1',
        timezone: 'Asia/Kolkata',
        startAt: validIst.toISO() as string,
        mode: 'IN_PERSON',
      });
      expect(badMode.valid).toBe(false);

      // Within 2-hour lead time
      const tooSoon = await validateBookingSlot({
        doctorId: 'doc_synthetic_1',
        timezone: 'Asia/Kolkata',
        startAt: DateTime.now().setZone('Asia/Kolkata').plus({ minutes: 30 }).toISO() as string,
        mode: 'ONLINE',
      });
      expect(tooSoon.valid).toBe(false);

      // Past 90-day horizon
      const tooFar = await validateBookingSlot({
        doctorId: 'doc_synthetic_1',
        timezone: 'Asia/Kolkata',
        startAt: DateTime.now().setZone('Asia/Kolkata').plus({ days: 95 }).toISO() as string,
        mode: 'ONLINE',
      });
      expect(tooFar.valid).toBe(false);

      // Invalid ISO string
      const invalidIso = await validateBookingSlot({
        doctorId: 'doc_synthetic_1',
        timezone: 'Asia/Kolkata',
        startAt: 'invalid-iso',
        mode: 'ONLINE',
      });
      expect(invalidIso.valid).toBe(false);
    });

    it('hides confirmed and active-hold slots while keeping cancelled/unbooked slots open', async () => {
      const tuesdaySlot = nextWeekdayIso('Asia/Kolkata', 2, 10, 0).toUTC().toJSDate();
      const tuesdayEnd = DateTime.fromJSDate(tuesdaySlot).plus({ minutes: 30 }).toJSDate();
      vi.mocked(prisma.appointment.findMany).mockResolvedValueOnce([
        { startAt: tuesdaySlot, endAt: tuesdayEnd },
      ] as never);

      const days = await getAvailability(makeDoctor() as never, 'ONLINE', 14);
      const allStarts = days.flatMap((d) => d.slots.map((s) => s.startAt));
      expect(allStarts).not.toContain(tuesdaySlot.toISOString());
    });
  });

  describe('Portal POST /api/appointments (identity, errors, simultaneous allocation)', () => {
    const validSlot = nextWeekdayIso('Asia/Kolkata', 2, 10, 0).toISO() as string;
    const baseBody = {
      doctorSlug: 'dr-synthetic-one',
      mode: 'ONLINE',
      startAt: validSlot,
      fullName: 'Synthetic Patient',
      email: 'patient@synthetic.test',
      phone: '+91 90000 00001',
      ageConfirmed: true,
      communicationPreference: 'EMAIL',
      consent: true,
    };

    it('rejects unauthenticated and non-PATIENT callers', async () => {
      const app = buildApp();
      await request(app).post('/api/appointments').send(baseBody).expect(401);
      await request(app)
        .post('/api/appointments')
        .set('x-test-user-id', 'doc_1')
        .set('x-test-role', 'DOCTOR')
        .send(baseBody)
        .expect(403);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('fails closed when provider is unverified/missing or schedule is empty', async () => {
      const app = buildApp();
      vi.mocked(prisma.doctorProfile.findFirst).mockResolvedValueOnce(null);
      await request(app)
        .post('/api/appointments')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send(baseBody)
        .expect(404);

      vi.mocked(prisma.doctorAvailability.findMany).mockResolvedValueOnce([] as never);
      await request(app)
        .post('/api/appointments')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send(baseBody)
        .expect(422);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('fails closed on DB error without returning confirmation or starting payment', async () => {
      vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Error('DB connection lost'));
      const res = await request(buildApp())
        .post('/api/appointments')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send(baseBody)
        .expect(500);
      expect(res.body.appointment).toBeUndefined();
      expect(createPaymentOrder).not.toHaveBeenCalled();
    });

    it('allows only one winner when two synthetic users allocate the same slot simultaneously (serialized tx)', async () => {
      vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: typeof prisma) => Promise<unknown>) => {
        const run = async () => {
          const tx = {
            appointment: {
              findFirst: async (args: { where: { doctorId: string; startAt: { lt: Date }; endAt: { gt: Date } } }) => {
                const now = new Date();
                return mockState.appointments.find(
                  (a) =>
                    a.doctorId === args.where.doctorId &&
                    a.startAt.getTime() < args.where.startAt.lt.getTime() &&
                    a.endAt.getTime() > args.where.endAt.gt.getTime() &&
                    (['CONFIRMED', 'IN_PROGRESS'].includes(a.status) ||
                      (a.status === 'PENDING_PAYMENT' && a.holdExpiresAt && a.holdExpiresAt > now)),
                ) || null;
              },
              create: async (args: { data: Record<string, unknown> }) => {
                const record = makeAppointmentRecord({
                  id: `appt_${mockState.appointments.length + 1}`,
                  bookingId: String(args.data.bookingId),
                  doctorId: String(args.data.doctorId),
                  patientId: String(args.data.patientId),
                  mode: String(args.data.mode),
                  status: String(args.data.status),
                  startAt: args.data.startAt as Date,
                  endAt: args.data.endAt as Date,
                  holdExpiresAt: args.data.holdExpiresAt as Date,
                });
                mockState.appointments.push(record);
                return record;
              },
            },
          };
          return callback(tx as never);
        };
        const next = mockState.txQueue.then(run, run);
        mockState.txQueue = next.then(() => undefined, () => undefined);
        return next;
      }) as never);

      vi.mocked(prisma.appointment.findUniqueOrThrow).mockImplementation((async (args: { where: { id: string } }) =>
        mockState.appointments.find((a) => a.id === args.where.id)
      ) as never);

      const app = buildApp();
      const [resA, resB] = await Promise.all([
        request(app)
          .post('/api/appointments')
          .set('x-test-user-id', 'synthetic_a')
          .set('x-test-role', 'PATIENT')
          .send({ ...baseBody, fullName: 'Synthetic A', email: 'a@synthetic.test' }),
        request(app)
          .post('/api/appointments')
          .set('x-test-user-id', 'synthetic_b')
          .set('x-test-role', 'PATIENT')
          .send({ ...baseBody, fullName: 'Synthetic B', email: 'b@synthetic.test' }),
      ]);

      const statuses = [resA.status, resB.status].sort((x, y) => x - y);
      expect(statuses).toEqual([201, 409]);
      expect(mockState.appointments).toHaveLength(1);
    });

    it('blocks demo clinician profiles from accepting bookings or starting payment', async () => {
      vi.mocked(prisma.doctorProfile.findFirst).mockResolvedValueOnce(makeDoctor({ isDemo: true }) as never);
      const res = await request(buildApp())
        .post('/api/appointments')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send(baseBody)
        .expect(409);
      expect(res.body.code).toBe('DEMO_PROFILE_NOT_BOOKABLE');
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(createPaymentOrder).not.toHaveBeenCalled();
    });

    it('maps database serialization conflict (P2034) to 409 without false confirmation', async () => {
      vi.mocked(prisma.$transaction).mockRejectedValueOnce({ code: 'P2034', message: 'could not serialize' });
      const res = await request(buildApp())
        .post('/api/appointments')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send(baseBody)
        .expect(409);
      expect(res.body.appointment).toBeUndefined();
      expect(createPaymentOrder).not.toHaveBeenCalled();
    });
  });

  describe('Portal POST /api/appointments/:id/reschedule (safety & concurrency)', () => {
    const initialStart = nextWeekdayIso('Asia/Kolkata', 2, 10, 0).toUTC().toJSDate();
    const initialEnd = DateTime.fromJSDate(initialStart).plus({ minutes: 30 }).toJSDate();
    const targetIso = nextWeekdayIso('Asia/Kolkata', 2, 11, 0).toISO() as string;

    it('blocks rescheduling for demo profiles and expired PENDING_PAYMENT holds', async () => {
      const app = buildApp();
      const demoAppt = makeAppointmentRecord({
        id: 'appt_demo',
        bookingId: 'NC-DEMO',
        doctorId: 'doc_synthetic_1',
        patientId: 'pat_p1',
        mode: 'ONLINE',
        status: 'CONFIRMED',
        startAt: initialStart,
        endAt: initialEnd,
        holdExpiresAt: null,
      });
      demoAppt.doctor.isDemo = true;
      vi.mocked(prisma.appointment.findUnique).mockResolvedValueOnce(demoAppt as never);
      const demoRes = await request(app)
        .post('/api/appointments/appt_demo/reschedule')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send({ startAt: targetIso })
        .expect(409);
      expect(demoRes.body.code).toBe('DEMO_PROFILE_NOT_BOOKABLE');

      const expiredAppt = makeAppointmentRecord({
        id: 'appt_expired',
        bookingId: 'NC-EXP',
        doctorId: 'doc_synthetic_1',
        patientId: 'pat_p1',
        mode: 'ONLINE',
        status: 'PENDING_PAYMENT',
        startAt: initialStart,
        endAt: initialEnd,
        holdExpiresAt: new Date(Date.now() - 60_000),
      });
      vi.mocked(prisma.appointment.findUnique).mockResolvedValueOnce(expiredAppt as never);
      const expRes = await request(app)
        .post('/api/appointments/appt_expired/reschedule')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send({ startAt: targetIso })
        .expect(409);
      expect(expRes.body.code).toBe('HOLD_EXPIRED');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('preserves PENDING_PAYMENT status on reschedule instead of bypassing payment', async () => {
      const pendingAppt = makeAppointmentRecord({
        id: 'appt_pending',
        bookingId: 'NC-PEND',
        doctorId: 'doc_synthetic_1',
        patientId: 'pat_p1',
        mode: 'ONLINE',
        status: 'PENDING_PAYMENT',
        startAt: initialStart,
        endAt: initialEnd,
        holdExpiresAt: new Date(Date.now() + 10 * 60_000),
      });
      let savedStatus = pendingAppt.status;
      let findFirstWhere: any = null;
      vi.mocked(prisma.appointment.findUnique).mockResolvedValueOnce(pendingAppt as never);
      vi.mocked(prisma.$transaction).mockImplementationOnce((async (cb: (tx: any) => Promise<unknown>) => {
        const tx = {
          appointment: {
            findFirst: async (args: any) => {
              findFirstWhere = args.where;
              return null;
            },
            updateMany: async (args: any) => {
              expect(args.where).toEqual({ id: 'appt_pending', status: 'PENDING_PAYMENT' });
              savedStatus = args.data.status;
              pendingAppt.status = savedStatus;
              pendingAppt.startAt = args.data.startAt;
              pendingAppt.endAt = args.data.endAt;
              return { count: 1 };
            },
            findUniqueOrThrow: async () => pendingAppt,
          },
          notification: { create: async () => ({}) },
        };
        return cb(tx);
      }) as never);

      const res = await request(buildApp())
        .post('/api/appointments/appt_pending/reschedule')
        .set('x-test-user-id', 'p1')
        .set('x-test-role', 'PATIENT')
        .send({ startAt: targetIso })
        .expect(200);
      expect(findFirstWhere.id).toEqual({ not: 'appt_pending' });
      expect(savedStatus).toBe('PENDING_PAYMENT');
      expect(res.body.appointment.status).toBe('PENDING_PAYMENT');
    });

    it('prevents concurrent reschedule double booking inside serialized transactions (200 + 409)', async () => {
      const targetStart = new Date(targetIso);
      const apptA = makeAppointmentRecord({
        id: 'appt_a',
        bookingId: 'NC-A',
        doctorId: 'doc_synthetic_1',
        patientId: 'pat_a',
        mode: 'ONLINE',
        status: 'CONFIRMED',
        startAt: initialStart,
        endAt: initialEnd,
        holdExpiresAt: null,
      });
      const apptB = makeAppointmentRecord({
        id: 'appt_b',
        bookingId: 'NC-B',
        doctorId: 'doc_synthetic_1',
        patientId: 'pat_b',
        mode: 'ONLINE',
        status: 'CONFIRMED',
        startAt: DateTime.fromJSDate(initialStart).minus({ hours: 1 }).toJSDate(),
        endAt: DateTime.fromJSDate(initialStart).minus({ minutes: 30 }).toJSDate(),
        holdExpiresAt: null,
      });
      mockState.appointments.push(apptA, apptB);

      vi.mocked(prisma.appointment.findUnique).mockImplementation((async (args: { where: { id: string } }) =>
        mockState.appointments.find((a) => a.id === args.where.id) || null
      ) as never);

      vi.mocked(prisma.$transaction).mockImplementation((async (cb: (tx: any) => Promise<unknown>) => {
        const run = async () => {
          const tx = {
            appointment: {
              findFirst: async (args: any) =>
                mockState.appointments.find(
                  (a) =>
                    a.id !== args.where.id?.not &&
                    a.doctorId === args.where.doctorId &&
                    a.startAt.getTime() < args.where.startAt.lt.getTime() &&
                    a.endAt.getTime() > args.where.endAt.gt.getTime() &&
                    ['CONFIRMED', 'IN_PROGRESS'].includes(a.status),
                ) || null,
              updateMany: async (args: any) => {
                const target = mockState.appointments.find((a) => a.id === args.where.id && a.status === args.where.status);
                if (!target) return { count: 0 };
                target.startAt = args.data.startAt;
                target.endAt = args.data.endAt;
                return { count: 1 };
              },
              findUniqueOrThrow: async (args: any) => mockState.appointments.find((a) => a.id === args.where.id),
            },
            notification: { create: async () => ({}) },
          };
          return cb(tx);
        };
        const next = mockState.txQueue.then(run, run);
        mockState.txQueue = next.then(() => undefined, () => undefined);
        return next;
      }) as never);

      const app = buildApp();
      const [resA, resB] = await Promise.all([
        request(app)
          .post('/api/appointments/appt_a/reschedule')
          .set('x-test-user-id', 'a')
          .set('x-test-role', 'PATIENT')
          .send({ startAt: targetIso }),
        request(app)
          .post('/api/appointments/appt_b/reschedule')
          .set('x-test-user-id', 'b')
          .set('x-test-role', 'PATIENT')
          .send({ startAt: targetIso }),
      ]);

      expect([resA.status, resB.status].sort((x, y) => x - y)).toEqual([200, 409]);
      const atTarget = mockState.appointments.filter((a) => a.startAt.getTime() === targetStart.getTime());
      expect(atTarget).toHaveLength(1);
    });
  });
});
