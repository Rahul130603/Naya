import { Router } from 'express';
import { z } from 'zod/v3';
import { prisma } from '../config/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { asyncHandler, validate } from '../utils/http';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';

export const storeOrdersRouter = Router();
export const orderTransitions: Record<string, string[]> = {
  RECEIVED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PACKING', 'CANCELLED'],
  PACKING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: ['REFUND_PENDING'],
  CANCELLED: ['REFUND_PENDING'],
  REFUND_PENDING: ['REFUNDED'],
  REFUNDED: [],
};
const labels: Record<string, string> = {
  RECEIVED: 'Order received', CONFIRMED: 'Order confirmed', PACKING: 'Packing',
  SHIPPED: 'Shipped', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled', REFUND_PENDING: 'Refund pending', REFUNDED: 'Refunded',
};
function present(row: any) {
  const d = row.detail || {};
  return {
    id: row.reference, status: labels[row.status] || row.status, statusCode: row.status,
    name: row.patientName, email: row.email, phone: row.phone, createdAt: row.createdAt,
    address: d.address, city: d.city, postcode: d.postcode,
    total: d.totalRupees, subtotal: d.totalRupees, delivery: 0, paymentMode: d.paymentMode,
    items: d.items || [], count: (d.items || []).reduce((n: number, item: any) => n + item.quantity, 0),
    carrier: d.carrier || null, trackingNumber: d.trackingNumber || null,
    estimatedDelivery: d.estimatedDelivery || null, history: d.history || [],
    nextStatuses: orderTransitions[row.status] || [],
  };
}
storeOrdersRouter.get('/store-orders', requireAuth, asyncHandler(async (req, res) => {
  const rows = await prisma.patientActivity.findMany({
    where: { type: 'STORE_ORDER', detail: { path: ['userId'], equals: req.user!.id } },
    orderBy: { createdAt: 'desc' }, take: 500,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ orders: rows.map(present) });
}));
storeOrdersRouter.get('/admin/store-orders', requireAuth, requireRole('ADMIN', 'STORE_MANAGER'), asyncHandler(async (_req, res) => {
  const rows = await prisma.patientActivity.findMany({ where: { type: 'STORE_ORDER' }, orderBy: { createdAt: 'desc' }, take: 500 });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ orders: rows.map(present) });
}));
const updateSchema = z.object({
  expectedStatus: z.string(), status: z.enum(['CONFIRMED', 'PACKING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REFUND_PENDING', 'REFUNDED']),
  carrier: z.string().trim().max(100).optional(), trackingNumber: z.string().trim().max(100).optional(),
  estimatedDelivery: z.string().trim().max(100).optional(), note: z.string().trim().max(500).default(''),
  refundReference: z.string().trim().max(150).optional(),
});
storeOrdersRouter.patch('/admin/store-orders/:reference', requireAuth, requireRole('ADMIN', 'STORE_MANAGER'), validate(updateSchema), asyncHandler(async (req, res) => {
  const input = req.body as z.infer<typeof updateSchema>;
  const row = await prisma.patientActivity.findFirst({ where: { reference: req.params.reference, type: 'STORE_ORDER' } });
  if (!row) throw new NotFoundError('Order not found.');
  if (row.status !== input.expectedStatus) throw new ConflictError('Order changed. Refresh before saving.');
  if (!orderTransitions[row.status]?.includes(input.status)) throw new ValidationError({ status: ['This status transition is not allowed.'] });
  const detail = (row.detail || {}) as Record<string, any>;
  const carrier = input.carrier ?? detail.carrier;
  const trackingNumber = input.trackingNumber ?? detail.trackingNumber;
  if (input.status === 'SHIPPED' && (!carrier || !trackingNumber)) throw new ValidationError({ trackingNumber: ['Enter courier name and tracking number before shipping.'] });
  if (['CANCELLED', 'REFUND_PENDING', 'REFUNDED'].includes(input.status) && !input.note) throw new ValidationError({ note: ['Enter the cancellation or refund reason.'] });
  if (input.status === 'REFUNDED' && !input.refundReference) throw new ValidationError({ refundReference: ['Enter the actual completed refund transaction reference.'] });
  const history = [...(detail.history || []), { status: labels[input.status], at: new Date().toISOString(), note: input.note }];
  const nextDetail = { ...detail, carrier: carrier || null, trackingNumber: trackingNumber || null,
    estimatedDelivery: input.estimatedDelivery ?? detail.estimatedDelivery ?? null, history,
    ...(input.refundReference ? { refundReference: input.refundReference } : {}) };
  const updated = await prisma.patientActivity.updateMany({ where: { id: row.id, status: row.status, detail: { equals: row.detail! } }, data: { status: input.status, detail: nextDetail } });
  if (!updated.count) throw new ConflictError('Order changed. Refresh before saving.');
  res.json({ order: present({ ...row, status: input.status, detail: nextDetail }) });
}));
