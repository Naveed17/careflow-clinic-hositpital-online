import 'server-only';
import mongoose from 'mongoose';
import { ApiError, type ApiContext } from './api';
import { MODULES_BY_TYPE } from '@/lib/access';
import { DiagnosticOrder } from '@/models/DiagnosticOrder';

/** X-Ray module is available and switched on for this business. */
export function xrayEnabled(ctx: ApiContext): boolean {
  const type = ctx.business.type as keyof typeof MODULES_BY_TYPE;
  return (MODULES_BY_TYPE[type] ?? []).includes('xray') && !(ctx.business.settings?.disabledModules ?? []).includes('xray');
}

/**
 * Which diagnostic orders this user may work on: Lab module → lab tests, X-Ray module →
 * radiology. When X-Ray is switched off, radiology stays in the Lab queue as before.
 */
export function diagCategories(ctx: ApiContext): ('lab' | 'radiology')[] {
  const m = ctx.session.modules;
  const out: ('lab' | 'radiology')[] = [];
  if (m.includes('lab')) out.push('lab');
  if (m.includes('xray') || (m.includes('lab') && !xrayEnabled(ctx))) out.push('radiology');
  if (out.length === 0) throw new ApiError(403, 'You do not have access to this section.');
  return out;
}

/** 403 unless the order's category is one this user may open. */
export async function assertOrderAccess(ctx: ApiContext, id: string): Promise<void> {
  const cats = diagCategories(ctx);
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid order.');
  const o = await DiagnosticOrder.findOne({ _id: id, businessId: ctx.businessId }).select('category').lean();
  if (!o) throw new ApiError(404, 'Order not found.');
  if (!cats.includes(o.category as 'lab' | 'radiology')) throw new ApiError(403, 'You do not have access to this section.');
}
