import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PUBLIC_SCHEDULER_AVAILABLE,
  SCHEDULER_ERROR_CODES,
  buildConsentedChannels,
  submitSchedulerBooking,
} from '../src/lib/schedulerBooking.js';

const validNonDemoInput = {
  doctorId: 'doc_verified_1',
  isDemo: false,
  startAt: '2027-01-12T04:30:00.000Z',
  smsConsent: false,
  whatsappConsent: false,
};

test('PUBLIC_SCHEDULER_AVAILABLE defaults to false and fails closed without allocation or notification', async () => {
  assert.equal(PUBLIC_SCHEDULER_AVAILABLE, false);
  let allocated = false;
  let notified = false;
  const res = await submitSchedulerBooking(validNonDemoInput, {
    allocateFn: async () => {
      allocated = true;
      return { ok: true, bookingId: 'SHOULD-NOT-RUN' };
    },
    notifyFn: async () => {
      notified = true;
      return { ok: true };
    },
  });
  assert.equal(allocated, false);
  assert.equal(notified, false);
  assert.equal(res.ok, false);
  assert.equal(res.booked, false);
  assert.equal(res.bookingId, undefined);
  assert.equal(res.code, SCHEDULER_ERROR_CODES.UNAVAILABLE);
});

test('channel consent is strictly separate and never pre-selected or bundled', () => {
  assert.deepEqual(buildConsentedChannels(), []);
  assert.deepEqual(buildConsentedChannels({ smsConsent: false, whatsappConsent: false }), []);
  assert.deepEqual(buildConsentedChannels({ smsConsent: true, whatsappConsent: false }), ['SMS']);
  assert.deepEqual(buildConsentedChannels({ smsConsent: false, whatsappConsent: true }), ['WHATSAPP']);
  assert.deepEqual(buildConsentedChannels({ smsConsent: true, whatsappConsent: true }), ['SMS', 'WHATSAPP']);
});

test('rejects demo/unverified doctors and missing slots before calling allocator', async () => {
  let called = false;
  const allocateFn = async () => {
    called = true;
    return { ok: true, bookingId: 'X' };
  };
  const demo = await submitSchedulerBooking({ ...validNonDemoInput, isDemo: true }, { schedulerEnabled: true, allocateFn });
  assert.equal(demo.code, SCHEDULER_ERROR_CODES.DEMO_PROFILE);
  const noId = await submitSchedulerBooking({ ...validNonDemoInput, doctorId: '' }, { schedulerEnabled: true, allocateFn });
  assert.equal(noId.code, SCHEDULER_ERROR_CODES.DEMO_PROFILE);
  const noSlot = await submitSchedulerBooking({ ...validNonDemoInput, startAt: '' }, { schedulerEnabled: true, allocateFn });
  assert.equal(noSlot.code, SCHEDULER_ERROR_CODES.VALIDATION_ERROR);
  assert.equal(called, false);
});

test('fails closed on offline, timeout, 503, and non-OK responses with no false booking or notification', async () => {
  let notified = false;
  const notifyFn = async () => {
    notified = true;
    return { ok: true };
  };

  // Offline error
  const offline = await submitSchedulerBooking(validNonDemoInput, {
    schedulerEnabled: true,
    allocateFn: async () => {
      throw new TypeError('Failed to fetch');
    },
    notifyFn,
  });
  assert.equal(offline.booked, false);
  assert.equal(offline.bookingId, undefined);
  assert.equal(offline.code, SCHEDULER_ERROR_CODES.OFFLINE);

  // Timeout (AbortError)
  const timeout = await submitSchedulerBooking(validNonDemoInput, {
    schedulerEnabled: true,
    allocateFn: async () => {
      const e = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    },
    notifyFn,
  });
  assert.equal(timeout.booked, false);
  assert.equal(timeout.code, SCHEDULER_ERROR_CODES.TIMEOUT);

  // 503 Service Unavailable
  const s503 = await submitSchedulerBooking(validNonDemoInput, {
    schedulerEnabled: true,
    allocateFn: async () => ({ ok: false, status: 503, message: 'Schedule unavailable' }),
    notifyFn,
  });
  assert.equal(s503.booked, false);
  assert.equal(s503.code, SCHEDULER_ERROR_CODES.UNAVAILABLE);

  // 409 / 500 non-OK
  const s409 = await submitSchedulerBooking(validNonDemoInput, {
    schedulerEnabled: true,
    allocateFn: async () => ({ ok: false, status: 409, message: 'Slot taken' }),
    notifyFn,
  });
  assert.equal(s409.booked, false);
  assert.equal(s409.code, SCHEDULER_ERROR_CODES.SERVER_ERROR);

  assert.equal(notified, false);
});

test('handles idempotent retries and keeps booking outcome separate from notification failure (mocked)', async () => {
  const seenKeys = new Map();
  let allocCalls = 0;
  let notifyCalls = 0;
  const allocateFn = async () => {
    allocCalls += 1;
    return { ok: true, bookingId: 'MOCK-BK-1', statusLabel: 'PENDING_PAYMENT' };
  };
  const notifyFn = async () => {
    notifyCalls += 1;
    throw new Error('Notification down');
  };

  const first = await submitSchedulerBooking(
    { ...validNonDemoInput, whatsappConsent: true },
    { schedulerEnabled: true, allocateFn, notifyFn, idempotencyKey: 'idem-sched-1', seenKeys },
  );
  const second = await submitSchedulerBooking(
    { ...validNonDemoInput, whatsappConsent: true },
    { schedulerEnabled: true, allocateFn, notifyFn, idempotencyKey: 'idem-sched-1', seenKeys },
  );
  assert.equal(allocCalls, 1);
  assert.equal(notifyCalls, 1);
  assert.deepEqual(first, second);
  assert.equal(first.booked, true);
  assert.equal(first.notified, false);
  assert.deepEqual(first.channels, ['WHATSAPP']);
});

import {
  normalizeServerAppointment,
  fetchPatientAppointments,
} from '../src/lib/bookingApi.js';
import { practiceScheduleToAvailabilityWindows } from '../src/lib/practiceSchedule.js';

test('practiceScheduleToAvailabilityWindows converts Doctor Dashboard selections into non-overlapping DoctorAvailability windows', () => {
  const windows = practiceScheduleToAvailabilityWindows({
    slotMinutes: 30,
    modes: { online: { start: '09:00', end: '18:00' } },
    days: {
      Monday: { online: true },
      Tuesday: { online: false },
      Wednesday: { online: true },
    },
    selected: {
      Monday: { online: [600, 630, 660, 840] }, // 10:00-11:30, 14:00-14:30
    },
  });
  assert.deepEqual(windows, [
    { weekday: 1, startMinute: 600, endMinute: 690, mode: 'ONLINE', slotMinutes: 30 },
    { weekday: 1, startMinute: 840, endMinute: 870, mode: 'ONLINE', slotMinutes: 30 },
    { weekday: 3, startMinute: 540, endMinute: 1080, mode: 'ONLINE', slotMinutes: 30 },
  ]);
});

test('normalizeServerAppointment maps server appointment fields for PatientDashboard calendar and counts', () => {
  const mapped = normalizeServerAppointment({
    id: 'appt_1',
    bookingId: 'NC-123456',
    status: 'CONFIRMED',
    mode: 'ONLINE',
    startAt: '2027-01-01T03:30:00.000Z',
    endAt: '2027-01-01T04:00:00.000Z',
    timezone: 'Asia/Kolkata',
    doctor: {
      id: 'doc_1',
      slug: 'dr-live',
      name: 'Dr. Live Synthetic',
      title: 'Consultant',
      feePaise: 150000,
      specializations: [{ slug: 'sexology', name: 'Clinical Sexologist' }],
    },
    payment: {
      id: 'pay_1',
      amountPaise: 150000,
      taxPaise: 27000,
      totalPaise: 177000,
      status: 'DEMO_PAID',
      provider: 'DEMO',
    },
  });
  assert.equal(mapped.doctorName, 'Dr. Live Synthetic');
  assert.equal(mapped.doctorSpecialty, 'Clinical Sexologist');
  assert.equal(mapped.bookingId, 'NC-123456');
  assert.equal(mapped.status, 'CONFIRMED');
  assert.equal(mapped.paymentStatus, 'DEMO_PAID');
  assert.equal(mapped.date, '2027-01-01T03:30:00.000Z');
  assert.equal(mapped.fee, 1770);
  assert.match(mapped.day, /1 Jan,?\s*2027/);
  assert.match(mapped.timeSlot, /9:00/);
  assert.equal(mapped.isServer, true);
});

test('fetchPatientAppointments returns ok:false on API error or offline (never false empty state)', async () => {
  const prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({ message: 'DB down' }) });
    const errRes = await fetchPatientAppointments('all');
    assert.equal(errRes.ok, false);
    assert.equal(errRes.status, 500);
    assert.equal(errRes.message, 'DB down');

    globalThis.fetch = async () => { throw new TypeError('offline'); };
    const offRes = await fetchPatientAppointments('all');
    assert.equal(offRes.ok, false);
    assert.equal(offRes.status, 0);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('AppointmentScheduler.jsx restores original split-card design while using live server API without static DOCTORS', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/components/AppointmentScheduler.jsx'), 'utf8');
  assert.match(src, /Book Online Consult/);
  assert.match(src, /Availability/);
  assert.match(src, /Available Slots/);
  assert.match(src, /Confirm Schedule/);
  assert.match(src, /Morning/);
  assert.match(src, /Afternoon/);
  assert.match(src, /Evening/);
  assert.match(src, /ShieldCheck/);
  assert.match(src, /Globe2/);
  assert.match(src, /fetchBookableDoctors/);
  assert.match(src, /fetchDoctorAvailability/);
  assert.match(src, /createAppointment/);
  assert.match(src, /verifyAppointmentPayment/);
  assert.match(src, /No verified clinicians are currently accepting bookings/);
  assert.doesNotMatch(src, /DOCTORS/);
  assert.doesNotMatch(src, /BOOKING_SERVICES/);
  assert.doesNotMatch(src, /recordBooking/);
  assert.doesNotMatch(src, /submitBookingNotification/);
  assert.doesNotMatch(src, /crypto\.randomUUID/);
  assert.match(src, /\[smsConsent, setSmsConsent\] = useState\(false\)/);
  assert.match(src, /\[whatsappConsent, setWhatsappConsent\] = useState\(false\)/);
  assert.doesNotMatch(src, /'SMS', 'WHATSAPP'/);
});

test('DoctorDirectory.jsx loads authoritative slots and refreshes after schedule publishing', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/components/DoctorDirectory.jsx'), 'utf8');
  assert.match(src, /fetchBookableDoctors/);
  assert.match(src, /fetchDoctorAvailability/);
  assert.match(src, /doc\.isServerBookable && availability\.hasPublishedSchedule && availability\.slots\.length > 0/);
  assert.match(src, /onBookAppointment\?\.\(doc, 'online'\)/);
  assert.match(src, /Booking Unavailable/);
  assert.match(src, /nayacura:availability-published/);
  assert.match(src, /\[scheduleVersion, registryVersion\]/);
});

test('PatientDashboardPage.jsx shows loading and error retry states instead of false empty state', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/pages/PatientDashboardPage.jsx'), 'utf8');
  assert.match(src, /appointmentsLoading/);
  assert.match(src, /appointmentsError/);
  assert.match(src, /onRefreshAppointments/);
  assert.match(src, /paymentStatus/);
});

test('BookingModal.jsx uses the same authoritative bookingApi without local schedules or display-name inference', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/components/BookingModal.jsx'), 'utf8');
  assert.match(src, /fetchDoctorAvailability/);
  assert.match(src, /createAppointment/);
  assert.match(src, /verifyAppointmentPayment/);
  assert.match(src, /verified server ID or slug/);
  assert.doesNotMatch(src, /practiceSchedule/);
  assert.doesNotMatch(src, /recordBooking/);
  assert.doesNotMatch(src, /submitBookingNotification/);
  assert.doesNotMatch(src, /'SMS', 'WHATSAPP'/);
});
