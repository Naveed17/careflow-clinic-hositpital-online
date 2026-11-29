import 'server-only';
import { z } from 'zod';

export const branchSchema = z.object({
  name: z.string().trim().min(2).max(80),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  isActive: z.boolean().default(true),
});
