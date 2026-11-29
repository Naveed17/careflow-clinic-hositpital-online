import 'server-only';
import { ApiError, type ApiContext } from './api';
import type { ModuleKey } from '@/lib/access';

/** For routes shared by several hospital screens (admissions, ER, bed board, OT). */
export function requireAnyModule(ctx: ApiContext, ...modules: ModuleKey[]): void {
  if (!modules.some((m) => ctx.session.modules.includes(m))) throw new ApiError(403, 'You do not have access to this section.');
}
export const HOSPITAL_MODULES: ModuleKey[] = ['admissions', 'emergency', 'bed_board', 'ot'];
