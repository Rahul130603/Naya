import { Router } from 'express';
import { z } from 'zod/v3';
import { asyncHandler, validate } from '../utils/http';
import { formLimiter } from '../middleware/rateLimit';
import { recordActivity } from '../services/activity';
import { normalizePhone } from '../services/messaging';
import { createHash, randomUUID } from 'node:crypto';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth';
import { sendStoreOrderConfirmation } from '../services/mailer';
import { storeStockRouter } from './storeStock';
import { storeOrdersRouter } from './storeOrders';
import { logger } from '../utils/logger';
import { ConflictError } from '../utils/errors';

/**
 * Lightweight endpoints the public marketing site calls so every store order and
 * video/audio consult request reaches the admin operations console.
 */
export const publicActivityRouter = Router();
publicActivityRouter.use(storeOrdersRouter);
publicActivityRouter.use(storeStockRouter);

function reference(prefix: string) {
  return `${prefix}-${Math.floor(100000 + Math.random() * 900000)}`;
}

const storeOrderSchema = z.object({
  reference: z.string().trim().max(40).optional(),
  fullName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(20),
  email: z.string().trim().max(120).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().max(150).optional(),
        title: z.string().trim().min(1).max(160),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(20),
  totalRupees: z.number().min(0).max(500000),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(80).optional(),
  postcode: z.string().trim().max(10).optional(),
  paymentMode: z.enum(['COD', 'ONLINE']).default('COD'),
});

publicActivityRouter.post(
  '/store-orders',
  requireAuth,
  formLimiter,
  validate(storeOrderSchema),
  asyncHandler(async (req, res) => {
    const input = { ...(req.body as z.infer<typeof storeOrderSchema>), email: req.user!.email };
    const ref = input.reference || `NC-ORD-${randomUUID()}`;
    const key = `store-order-receipt:${ref}`;
    const availability = await prisma.platformSetting.findMany({ where: { key: { startsWith: 'store-stock:' } } });
    const unavailable = availability.map(row => JSON.parse(row.value)).filter(stock => stock.outOfStock === true);
    const fingerprint = createHash('sha256').update(JSON.stringify({ ...input, userId: req.user!.id })).digest('hex');
    let receipt = { reference: ref, status: 'Received', createdAt: new Date().toISOString(), fingerprint };
    let newOrder = false;
    try {
      await prisma.$transaction(async tx => {
        await tx.platformSetting.create({ data: { key, value: JSON.stringify(receipt) } });
        if (input.items.some(item => unavailable.some(stock => stock.productId === item.productId || stock.title.trim().toLowerCase() === item.title.trim().toLowerCase()))) {
          throw new ConflictError('An item in your bag is out of stock. Remove it before placing your order.');
        }

        await tx.patientActivity.create({ data: {
          type: 'STORE_ORDER', reference: ref, status: 'RECEIVED',
          patientName: input.fullName, phone: normalizePhone(input.phone) ?? input.phone,
          email: input.email ?? null,
          summary: `${input.items.length} items · ₹${input.totalRupees} · ${input.paymentMode === 'COD' ? 'Payment on delivery' : 'Payment pending verification'}`,
          detail: { userId: req.user!.id, history: [{ status: 'Order received', at: receipt.createdAt, note: '' }], items: input.items, totalRupees: input.totalRupees,
            city: input.city ?? null, postcode: input.postcode ?? null,
            address: input.address ?? null, paymentMode: input.paymentMode },
        } });
      });
      newOrder = true;
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
      const existing = await prisma.platformSetting.findUnique({ where: { key } });
      if (!existing) throw error;
      const saved = JSON.parse(existing.value) as typeof receipt;
      if (saved.fingerprint !== fingerprint) throw new ConflictError('This order reference has already been used. Reopen your bag to start a new order.');
      receipt = saved;
    }
    let emailStatus = 'previously_processed';
    if (newOrder) {
      try {
        const result = await sendStoreOrderConfirmation({ ...input, reference: receipt.reference });
        emailStatus = result.delivered ? 'sent' : 'failed';
      } catch {
        emailStatus = 'failed';
        logger.warn('store_order.email_failed', { reference: receipt.reference });
      }
    }
    res.status(201).json({ emailStatus, reference: receipt.reference, status: receipt.status, createdAt: receipt.createdAt, message: 'Order received. Fulfilment and delivery details are pending.' });
  }),
);

const consultRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(20),
  doctorName: z.string().trim().max(120).optional(),
  mode: z.enum(['VIDEO', 'AUDIO']).default('VIDEO'),
  preferredTime: z.string().trim().max(60).optional(),
});

publicActivityRouter.post(
  '/consult-requests',
  formLimiter,
  validate(consultRequestSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof consultRequestSchema>;
    const ref = reference('NC-CON');

    await recordActivity({
      type: 'VIDEO_CONSULT',
      reference: ref,
      patientName: input.fullName,
      phone: normalizePhone(input.phone) ?? input.phone,
      summary: `${input.mode === 'AUDIO' ? 'Audio' : 'Video'} consult${input.doctorName ? ` · ${input.doctorName}` : ''}${input.preferredTime ? ` · ${input.preferredTime}` : ''}`,
      detail: {
        doctorName: input.doctorName ?? null,
        mode: input.mode,
        preferredTime: input.preferredTime ?? null,
      },
    });

    res.status(201).json({ reference: ref, message: 'Consultation request received.' });
  }),
);
