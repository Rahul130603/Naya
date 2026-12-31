import { Router } from 'express';
import { z } from 'zod/v3';
import { prisma } from '../config/prisma';
import { asyncHandler, validate } from '../utils/http';
import { formLimiter } from '../middleware/rateLimit';
import { bookingRequestSchema } from '../validators/schemas';
import {
  buildBookingSms,
  buildBookingWhatsApp,
  formatWhen,
  normalizePhone,
  sendBookingNotifications,
} from '../services/messaging';
import { audit } from '../utils/audit';
import { recordActivity } from '../services/activity';
import { sendBookingConfirmation } from '../services/mailer';
import { notifyDoctorOfNewBooking } from '../services/callReminders';
import { ValidationError } from '../utils/errors';
import { requireAuth, requireRole } from '../middleware/auth';

export const bookingRequestsRouter = Router();

const normalizeDoctorName = (value: string) =>
  String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Short, human-readable reference the patient can quote on a call.
 * Mirrors the `NC-XXXXXX` format the booking dialog has always displayed.
 */
function publicReference() {
  return `NC-${Math.floor(100000 + Math.random() * 900000)}`;
}

bookingRequestsRouter.get(
  '/booking-requests',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const doctorFilter = req.user!.role === 'DOCTOR'
      ? req.user!.name
      : typeof req.query.doctorName === 'string' ? req.query.doctorName.trim() : '';
    const normalizedFilter = doctorFilter ? normalizeDoctorName(doctorFilter) : '';

    const rows = await prisma.patientActivity.findMany({
      where: { type: 'BOOKING_REQUEST' },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const bookings = rows
      .map((row) => {
        const detail = (row.detail && typeof row.detail === 'object' ? row.detail : {}) as Record<string, unknown>;
        const doctorName = typeof detail.doctorName === 'string' ? detail.doctorName : '';
        return {
          id: row.reference,
          reference: row.reference,
          doctorName,
          specialty: typeof detail.specialty === 'string' ? detail.specialty : '',
          patientName: row.patientName || 'Patient',
          phone: row.phone || '',
          email: row.email || '',
          when: typeof detail.when === 'string' ? detail.when : '',
          startAt: typeof detail.startAt === 'string' ? detail.startAt : null,
          dateLabel: typeof detail.dateLabel === 'string' ? detail.dateLabel : null,
          slotLabel: typeof detail.slotLabel === 'string' ? detail.slotLabel : null,
          feeRupees: typeof detail.feeRupees === 'number' ? detail.feeRupees : null,
          durationMinutes: typeof detail.durationMinutes === 'number' ? detail.durationMinutes : 30,
          mode: typeof detail.mode === 'string' ? detail.mode : 'ONLINE',
          age: typeof detail.age === 'string' ? detail.age : '',
          gender: typeof detail.gender === 'string' ? detail.gender : '',
          reason: typeof detail.reason === 'string' ? detail.reason : '',
          status: row.status === 'NEW' ? 'Confirmed' : row.status,
          createdAt: row.createdAt.toISOString(),
        };
      })
      .filter((item) => !normalizedFilter || normalizeDoctorName(item.doctorName) === normalizedFilter);

    res.setHeader('Cache-Control', 'no-store');
    res.json({ bookings });
  }),
);

bookingRequestsRouter.post(
  '/booking-requests',
  formLimiter,
  validate(bookingRequestSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof bookingRequestSchema>;

    const phone = normalizePhone(input.phone);
    if (!phone) {
      throw new ValidationError({ phone: ['Please enter a valid mobile number.'] });
    }

    if (input.startAt) {
      const requestedAt = new Date(input.startAt);
      if (!Number.isFinite(requestedAt.getTime()) || requestedAt.getTime() <= Date.now()) {
        throw new ValidationError({
          startAt: ['This time slot has already passed. Please select an upcoming slot.'],
        });
      }
    }

    // Fail closed: public booking requests do not yet have immutable doctorId
    // schedule verification or atomic double-booking allocation. Prevent writes
    // and external notifications until authoritative allocation is implemented.
    res.status(503).json({
      code: 'BOOKING_SCHEDULE_UNAVAILABLE',
      message:
        'Live clinician schedule verification and slot allocation are not yet enabled. No booking was created and no notification was sent.',
    });
  }),
);
