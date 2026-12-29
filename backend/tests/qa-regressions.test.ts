import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/prisma', () => ({ prisma: {
  platformSetting: { create: vi.fn(), findUnique: vi.fn() },
  patientActivity: { create: vi.fn(), findMany: vi.fn() },
  supportTicket: { create: vi.fn() },
  session: { findUnique: vi.fn() },
  $transaction: vi.fn(),
} }));
vi.mock('../src/utils/audit', () => ({ audit: vi.fn(async () => undefined) }));
vi.mock('../src/services/mailer', () => ({
  sendSupportAcknowledgement: vi.fn(async () => ({ delivered: false })),
  sendBookingConfirmation: vi.fn(),
  sendStoreOrderConfirmation: vi.fn(async () => ({ delivered: true })),
}));
vi.mock('../src/services/callReminders', () => ({ notifyDoctorOfNewBooking: vi.fn() }));
vi.mock('../src/services/messaging', () => ({
  normalizePhone: (value: string) => value,
  buildBookingSms: vi.fn(), buildBookingWhatsApp: vi.fn(), formatWhen: vi.fn(), sendBookingNotifications: vi.fn(),
}));

import { sendStoreOrderConfirmation } from '../src/services/mailer';
import { prisma } from '../src/config/prisma';
import { publicActivityRouter } from '../src/routes/publicActivity';
import { supportRouter } from '../src/routes/support';
import { bookingRequestsRouter } from '../src/routes/bookingRequests';
import { errorHandler } from '../src/utils/http';

function app(role?: string) {
  const server = express();
  server.use(express.json());
  server.use(cookieParser());
  if (role) server.use((req, _res, next) => {
    req.user = { id: 'test-user', role, name: 'Dr. Scope', email: 'scope@example.test', emailVerified: true };
    next();
  });
  server.use('/api/support', supportRouter);
  server.use('/api', publicActivityRouter, bookingRequestsRouter);
  server.use(errorHandler);
  return server;
}

const order = { reference: 'NC-STORE-regression', fullName: 'QA Test', phone: '9000000000', items: [{ title: 'Wellness product', quantity: 1 }], totalRupees: 449, address: 'Test address', city: 'Chennai', postcode: '600001', paymentMode: 'COD' };
const support = { name: 'QA Test', email: 'qa@example.test', category: 'GENERAL', subject: 'Website contact inquiry', message: 'A synthetic support test message.' };

describe('Manual QA regressions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async callback => (callback as Function)(prisma));
    vi.mocked(prisma.patientActivity.findMany).mockResolvedValue([]);
  });

  it('requires login before saving orders', async () => {
    await request(app()).post('/api/store-orders').send(order).expect(401);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('emails the session account instead of the supplied address', async () => {
    await request(app('PATIENT')).post('/api/store-orders').send({ ...order, email: 'other@example.test' }).expect(201);
    expect(sendStoreOrderConfirmation).toHaveBeenCalledWith(expect.objectContaining({ email: 'scope@example.test', reference: order.reference, items: order.items }));
  });

  it('keeps a saved order successful when email delivery fails', async () => {
    vi.mocked(sendStoreOrderConfirmation).mockRejectedValueOnce(new Error('SMTP unavailable'));
    const result = await request(app('PATIENT')).post('/api/store-orders').send(order).expect(201);
    expect(result.body.emailStatus).toBe('failed');
  });

  it('does not acknowledge an order if persistence fails', async () => {
    vi.mocked(prisma.patientActivity.create).mockRejectedValue(new Error('Database unavailable'));
    await request(app('PATIENT')).post('/api/store-orders').send(order).expect(500);
  });

  it('acknowledges a durable order without inventing shipment details', async () => {
    const result = await request(app('PATIENT')).post('/api/store-orders').send(order).expect(201);
    expect(prisma.patientActivity.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'RECEIVED', type: 'STORE_ORDER' }) }));
    expect(result.body).toMatchObject({ reference: order.reference, status: 'Received' });
    expect(result.body.trackingNumber).toBeUndefined();
  });

  it('returns the same receipt on a retry without creating a second activity', async () => {
    const first = await request(app('PATIENT')).post('/api/store-orders').send(order).expect(201);
    const saved = vi.mocked(prisma.platformSetting.create).mock.calls[0][0].data;
    vi.mocked(prisma.platformSetting.create).mockRejectedValue({ code: 'P2002' });
    vi.mocked(prisma.platformSetting.findUnique).mockResolvedValue(saved as never);
    const second = await request(app('PATIENT')).post('/api/store-orders').send(order).expect(201);
    expect(second.body.reference).toEqual(first.body.reference);
    expect(sendStoreOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(prisma.patientActivity.create).toHaveBeenCalledTimes(1);
    await request(app('PATIENT')).post('/api/store-orders').send({ ...order, totalRupees: 999 }).expect(409);
  });

  it('rejects invalid contact details before creating a ticket', async () => {
    await request(app()).post('/api/support/tickets').send({ ...support, email: 'not-a-contact' }).expect(422);
    expect(prisma.supportTicket.create).not.toHaveBeenCalled();
  });

  it('returns a support reference only after the ticket is saved', async () => {
    vi.mocked(prisma.supportTicket.create).mockRejectedValueOnce(new Error('Database unavailable'));
    await request(app()).post('/api/support/tickets').send(support).expect(500);
    vi.mocked(prisma.supportTicket.create).mockResolvedValueOnce({ id: 'ticket', reference: 'NC-SUPPORT-TEST', subject: support.subject, category: 'GENERAL', status: 'OPEN', createdAt: new Date(), email: support.email } as never);
    const saved = await request(app()).post('/api/support/tickets').send(support).expect(201);
    expect(saved.body.ticket.reference).toBe('NC-SUPPORT-TEST');
  });

  it('rejects guests and patients before accessing booking records', async () => {
    await request(app()).get('/api/booking-requests').expect(401);
    await request(app('PATIENT')).get('/api/booking-requests').expect(403);
    expect(prisma.patientActivity.findMany).not.toHaveBeenCalled();
  });

  it('scopes clinician records to the session name and lets administrators filter', async () => {
    const row = (doctorName: string) => ({ id: doctorName, reference: doctorName, createdAt: new Date(), type: 'BOOKING_REQUEST', detail: { doctorName }, status: 'NEW' });
    vi.mocked(prisma.patientActivity.findMany).mockResolvedValue([row('Dr. Scope'), row('Dr. Other')] as never);
    const clinician = await request(app('DOCTOR')).get('/api/booking-requests?doctorName=Dr.%20Other').expect(200);
    expect(clinician.body.bookings.map((entry: { doctorName: string }) => entry.doctorName)).toEqual(['Dr. Scope']);
    const admin = await request(app('ADMIN')).get('/api/booking-requests?doctorName=Dr.%20Other').expect(200);
    expect(admin.body.bookings.map((entry: { doctorName: string }) => entry.doctorName)).toEqual(['Dr. Other']);
  });

  it('reports a missing activity table as service unavailable instead of an unexplained 500', async () => {
    vi.mocked(prisma.patientActivity.findMany).mockRejectedValue({ code: 'P2021' });
    const response = await request(app('DOCTOR')).get('/api/booking-requests').expect(503);
    expect(response.body.code).toBe('DATABASE_SCHEMA_UNAVAILABLE');
  });
});
