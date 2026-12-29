import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config/prisma', () => ({ prisma: {
  platformSetting: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() },
  patientActivity: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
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
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([]);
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
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([{ value: JSON.stringify({ productId: 'a', title: order.items[0].title, outOfStock: true }) }] as never);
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


describe('Store order tracking', () => {
  const row = { id: 'activity', reference: order.reference, type: 'STORE_ORDER', status: 'RECEIVED', createdAt: new Date(), detail: { userId: 'test-user', items: order.items, totalRupees: 449 } };
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([]);
    vi.mocked(prisma.patientActivity.findMany).mockResolvedValue([]);
    vi.mocked(prisma.patientActivity.findFirst).mockResolvedValue(row as never);
    vi.mocked(prisma.patientActivity.updateMany).mockResolvedValue({ count: 1 });
  });
  it('protects order lists and admin writes', async () => {
    await request(app()).get('/api/store-orders').expect(401);
    await request(app('PATIENT')).get('/api/admin/store-orders').expect(403);
    await request(app('PATIENT')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'RECEIVED', status: 'CONFIRMED' }).expect(403);
    expect(prisma.patientActivity.updateMany).not.toHaveBeenCalled();
  });
  it('filters customer orders using the session identity', async () => {
    await request(app('PATIENT')).get('/api/store-orders?userId=someone-else').expect(200);
    expect(prisma.patientActivity.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { type: 'STORE_ORDER', detail: { path: ['userId'], equals: 'test-user' } } }));
  });
  it('saves confirmation with history and exposes the same status to customers', async () => {
    const response = await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'RECEIVED', status: 'CONFIRMED' }).expect(200);
    expect(response.body.order.status).toBe('Order confirmed');
    const args = vi.mocked(prisma.patientActivity.updateMany).mock.calls[0][0];
    expect(args.where).toMatchObject({ id: 'activity', status: 'RECEIVED' });
    vi.mocked(prisma.patientActivity.findMany).mockResolvedValue([{ ...row, ...args.data }] as never);
    const customer = await request(app('PATIENT')).get('/api/store-orders').expect(200);
    expect(customer.body.orders[0].status).toBe('Order confirmed');
    expect(customer.body.orders[0].history).toHaveLength(1);
  });
  it('rejects skipped and stale transitions', async () => {
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'RECEIVED', status: 'DELIVERED' }).expect(422);
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'PACKING', status: 'SHIPPED' }).expect(409);
    expect(prisma.patientActivity.updateMany).not.toHaveBeenCalled();
  });
  it('requires courier details for shipping and records them', async () => {
    vi.mocked(prisma.patientActivity.findFirst).mockResolvedValue({ ...row, status: 'PACKING' } as never);
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'PACKING', status: 'SHIPPED' }).expect(422);
    const result = await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'PACKING', status: 'SHIPPED', carrier: 'Test courier', trackingNumber: 'AWB123' }).expect(200);
    expect(result.body.order).toMatchObject({ status: 'Shipped', carrier: 'Test courier', trackingNumber: 'AWB123' });
  });
  it('handles cancellation and requires proof before recording a completed refund', async () => {
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'RECEIVED', status: 'CANCELLED' }).expect(422);
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'RECEIVED', status: 'CANCELLED', note: 'Customer requested cancellation' }).expect(200);
    vi.mocked(prisma.patientActivity.findFirst).mockResolvedValue({ ...row, status: 'CANCELLED' } as never);
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'CANCELLED', status: 'REFUND_PENDING', note: 'Payment collected, refund approved' }).expect(200);
    vi.mocked(prisma.patientActivity.findFirst).mockResolvedValue({ ...row, status: 'REFUND_PENDING' } as never);
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'REFUND_PENDING', status: 'REFUNDED', note: 'Refund completed' }).expect(422);
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'REFUND_PENDING', status: 'REFUNDED', note: 'Refund completed', refundReference: 'TEST-REFUND' }).expect(200);
  });
  it('completes the delivery lifecycle and prevents reopening a refunded order', async () => {
    let current = row;
    for (const status of ['CONFIRMED', 'PACKING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      vi.mocked(prisma.patientActivity.findFirst).mockResolvedValue(current as never);
      await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: current.status, status, carrier: 'Courier', trackingNumber: 'AWB123' }).expect(200);
      const data = vi.mocked(prisma.patientActivity.updateMany).mock.calls.at(-1)![0].data;
      current = { ...current, ...data } as typeof row;
    }
    expect((current.detail as any).history).toHaveLength(5);
    vi.mocked(prisma.patientActivity.findFirst).mockResolvedValue({ ...row, status: 'REFUNDED' } as never);
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'REFUNDED', status: 'CONFIRMED' }).expect(422);
  });
  it('rejects concurrent updates without overwriting history', async () => {
    vi.mocked(prisma.patientActivity.updateMany).mockResolvedValue({ count: 0 });
    await request(app('ADMIN')).patch(`/api/admin/store-orders/${order.reference}`).send({ expectedStatus: 'RECEIVED', status: 'CONFIRMED' }).expect(409);
  });
});


describe('Product availability', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([]);
    vi.mocked(prisma.$transaction).mockImplementation(async callback => (callback as Function)(prisma));
  });
  it('allows public stock reads and restricts stock changes to admins', async () => {
    await request(app()).get('/api/store-stock').expect(200);
    await request(app()).put('/api/admin/store-stock').send({ productId: 'a', title: 'Product', outOfStock: true }).expect(401);
    await request(app('PATIENT')).put('/api/admin/store-stock').send({ productId: 'a', title: 'Product', outOfStock: true }).expect(403);
    await request(app('ADMIN')).put('/api/admin/store-stock').send({ productId: 'a', title: 'Product', outOfStock: true }).expect(200);
    expect(prisma.platformSetting.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { key: 'store-stock:a' } }));
  });
  it('rejects checkout for unavailable products without saving an order or sending email', async () => {
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([{ value: JSON.stringify({ productId: 'a', title: order.items[0].title, outOfStock: true }) }] as never);
    await request(app('PATIENT')).post('/api/store-orders').send(order).expect(409);
    expect(prisma.patientActivity.create).not.toHaveBeenCalled();
    expect(sendStoreOrderConfirmation).not.toHaveBeenCalled();
  });
  it('allows checkout once the product is back in stock', async () => {
    vi.mocked(prisma.platformSetting.findMany).mockResolvedValue([{ value: JSON.stringify({ productId: 'a', title: order.items[0].title, outOfStock: false }) }] as never);
    await request(app('PATIENT')).post('/api/store-orders').send(order).expect(201);
  });
});
