import { parseBody, withApi } from '@/lib/server/api';
import { listUnits, saveUnit, unitSchema } from '@/lib/server/dialysis';

/** Dialysis units of this branch (Unit 1, Unit 2…). */
export const GET = withApi({ module: 'ot' }, async (_req, ctx) => listUnits(ctx));

export const POST = withApi({ module: 'ot' }, async (req, ctx) => saveUnit(ctx, await parseBody(req, unitSchema)));
