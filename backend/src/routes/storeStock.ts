import { Router } from 'express';
import { z } from 'zod/v3';
import { prisma } from '../config/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { asyncHandler, validate } from '../utils/http';

export const storeStockRouter = Router();
const schema = z.object({ productId: z.string().trim().min(1).max(150), title: z.string().trim().min(1).max(160), outOfStock: z.boolean() });
storeStockRouter.get('/store-stock', asyncHandler(async (_req, res) => {
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: 'store-stock:' } } });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ stock: rows.map(row => JSON.parse(row.value)) });
}));
storeStockRouter.put('/admin/store-stock', requireAuth, requireRole('ADMIN', 'STORE_MANAGER'), validate(schema), asyncHandler(async (req, res) => {
  const input = req.body as z.infer<typeof schema>;
  const key = `store-stock:${input.productId}`;
  await prisma.platformSetting.upsert({ where: { key }, create: { key, value: JSON.stringify(input) }, update: { value: JSON.stringify(input) } });
  res.json({ stock: input });
}));
