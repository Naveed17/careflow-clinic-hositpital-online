import 'server-only';
import mongoose from 'mongoose';
import type { ApiContext } from './api';
import { listSuppliers } from './pharmacy';
import { SupplierTx } from '@/models/Supplier';

/** Supplier Log: every supplier entry across suppliers (payables register), with filters. */
export async function supplierLog(ctx: ApiContext, q: { from: string; to: string; supplierId?: string | null; kind?: string | null }) {
  const filter: Record<string, unknown> = {
    businessId: ctx.businessId,
    at: { $gte: new Date(`${q.from}T00:00:00+05:00`), $lte: new Date(`${q.to}T23:59:59.999+05:00`) },
  };
  if (q.supplierId && mongoose.isValidObjectId(q.supplierId)) filter.supplierId = new mongoose.Types.ObjectId(q.supplierId);
  if (q.kind && q.kind !== 'all') filter.kind = q.kind;
  const [suppliers, rows] = await Promise.all([listSuppliers(ctx), SupplierTx.find(filter).sort({ at: -1 }).limit(1000).lean()]);
  const names = new Map(suppliers.map((s) => [String(s._id), s.name]));
  return {
    suppliers,
    rows: rows.map((r) => ({ ...r, supplierName: names.get(String(r.supplierId)) ?? '—' })),
  };
}
