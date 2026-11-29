import { parseBody, withApi } from '@/lib/server/api';
import { bedSchema, bedStatusSchema, saveBed, setBedStatus } from '@/lib/server/ipd';

/** Status from the board: reserve, maintenance, mark clean, available. */
export const POST = withApi({ module: 'bed_board' }, async (req, ctx, params) => setBedStatus(ctx, params.id, await parseBody(req, bedStatusSchema)));

/** Rename / move / switch off a bed (owner, manager). */
export const PATCH = withApi({ module: 'bed_board' }, async (req, ctx, params) => saveBed(ctx, await parseBody(req, bedSchema), params.id));
