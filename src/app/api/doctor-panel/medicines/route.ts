import { withApi } from '@/lib/server/api';
import { listMedicineNames } from '@/lib/server/prescriptions';

/** All medicine names (in stock or not) for the doctor's prescription picker. */
export const GET = withApi({ module: 'doctor_panel' }, async (_req, ctx) => listMedicineNames(ctx));
