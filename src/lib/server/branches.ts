import 'server-only';
import { z } from 'zod';
import { zPhoneOrBlank } from '@/lib/pk';

export const branchSchema = z.object({
  name: z.string().trim().min(2).max(80),
  address: z.string().trim().max(200).optional(),
  phone: zPhoneOrBlank,
  isActive: z.boolean().default(true),
});
