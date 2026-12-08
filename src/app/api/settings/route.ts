import { z } from 'zod';
import { zPhoneOrBlank } from '@/lib/pk';
import { ApiError, parseBody, withApi } from '@/lib/server/api';
import { writeAudit } from '@/lib/server/audit';
import { Business } from '@/models/Business';
import { MODULES } from '@/lib/access';

const opt = (max: number) => z.string().trim().max(max).optional();
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Settings the owner edits (handover 6.17). More groups join as their modules are built. */
const settingsSchema = z
  .object({
    // Profile & prints
    name: z.string().trim().min(2).max(100),
    address: opt(200),
    phone: zPhoneOrBlank,
    receiptHeader: opt(200),
    receiptFooter: opt(200),
    printerWidth: z.enum(['58mm', '80mm']),
    printPrimaryColor: z.string().regex(HEX, 'pick a colour'),
    printSecondaryColor: z.string().regex(HEX, 'pick a colour'),
    /** App theme colours; "" = CareFlow default. */
    appPrimaryColor: z.union([z.literal(''), z.string().regex(HEX, 'pick a colour')]),
    appSecondaryColor: z.union([z.literal(''), z.string().regex(HEX, 'pick a colour')]),
    /** Logo as an image data URL (resized in the browser); "" removes it. */
    logo: z.union([z.literal(''), z.string().max(700_000, 'logo image is too large').regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'logo must be a PNG, JPG or WebP image')]),
    consentText: opt(500),
    // Patients & OPD
    requirePatientPhone: z.boolean(),
    mrNumberStart: z.coerce.number().int().min(1).max(10_000_000),
    treatmentNumberStart: z.coerce.number().int().min(1).max(10_000_000),
    tokenNumbering: z.enum(['hospital', 'department', 'doctor']),
    simplifiedBilling: z.boolean(),
    manualPrescription: z.boolean(),
    requireCashShift: z.boolean(),
    // Govt card
    govtCardOpd: z.boolean(),
    govtCardIpd: z.boolean(),
    // Hospital (IPD / ER)
    roomChargeRule: z.enum(['per24h', 'calendar']),
    erFee: z.coerce.number().min(0).max(1_000_000),
    bedAfterDischarge: z.enum(['available', 'cleaning']),
    gatePass: z.boolean(),
    requireFullPaymentAtDischarge: z.boolean(),
    maxIpdVisitsPerDoctorPerDay: z.coerce.number().int().min(0).max(20),
    govtCardSchemeName: opt(60),
    // Prints
    enableTestSlip: z.boolean(),
    enableMedicineReceipt: z.boolean(),
    // Doctor commission (6.11)
    commissionDiscountMode: z.enum(['hospital_first', 'proportional']),
    commissionPayableOn: z.enum(['billing', 'realisation']),
    payoutCycle: z.enum(['monthly', 'weekly', 'on_demand']),
    // Pharmacy
    lowStockThreshold: z.coerce.number().int().min(0).max(100000),
    expiryAlertDays: z.coerce.number().int().min(0).max(730),
    // Dialysis / staff (phases 8, 11)
    dialyzerMaxReuse: z.coerce.number().int().min(1).max(30),
    lateGraceMinutes: z.coerce.number().int().min(0).max(120),
    latesPerDayCut: z.coerce.number().int().min(0).max(31),
    // Lab report footer (phase 9)
    labSignatories: z.array(z.object({ name: z.string().trim().min(2).max(60), title: z.string().trim().max(80).default('') })).max(3),
    // Modules in use
    disabledModules: z.array(z.enum(MODULES)),
  })
  .partial();

const SETTING_KEYS = [
  'receiptHeader', 'receiptFooter', 'printerWidth', 'printPrimaryColor', 'printSecondaryColor', 'appPrimaryColor', 'appSecondaryColor', 'consentText', 'requirePatientPhone', 'mrNumberStart',
  'treatmentNumberStart', 'tokenNumbering', 'simplifiedBilling', 'manualPrescription', 'requireCashShift', 'govtCardOpd',
  'govtCardSchemeName', 'disabledModules', 'govtCardIpd', 'roomChargeRule', 'erFee',
  'bedAfterDischarge', 'gatePass', 'requireFullPaymentAtDischarge', 'maxIpdVisitsPerDoctorPerDay',
  'enableTestSlip', 'enableMedicineReceipt', 'commissionDiscountMode', 'commissionPayableOn', 'payoutCycle',
  'lowStockThreshold', 'expiryAlertDays', 'labSignatories', 'dialyzerMaxReuse', 'lateGraceMinutes', 'latesPerDayCut',
] as const;

export const GET = withApi({}, async (_req, ctx) => {
  const b = ctx.business;
  return {
    name: b.name,
    type: b.type,
    address: b.address ?? '',
    phone: b.phone ?? '',
    logo: b.logo ?? null,
    settings: b.settings ?? {},
  };
});

export const PATCH = withApi({ roles: ['owner'] }, async (req, ctx) => {
  const input = await parseBody(req, settingsSchema);
  const set: Record<string, unknown> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.address !== undefined) set.address = input.address;
  if (input.phone !== undefined) set.phone = input.phone;
  if (input.logo !== undefined) set.logo = input.logo || null;
  for (const key of SETTING_KEYS) {
    if (input[key] !== undefined) set[`settings.${key}`] = input[key];
  }
  if (Object.keys(set).length === 0) throw new ApiError(400, 'Nothing to save.');
  const before = await Business.findById(ctx.businessId).lean();
  const after = await Business.findByIdAndUpdate(ctx.businessId, { $set: set }, { new: true, runValidators: true }).lean();
  await writeAudit(ctx, {
    action: 'settings.update',
    entity: 'Business',
    entityId: String(ctx.businessId),
    entityLabel: after?.name,
    oldValue: Object.fromEntries(Object.keys(set).map((k) => [k, k === 'logo' ? (before?.logo ? '[previous logo]' : null) : k.startsWith('settings.') ? (before?.settings as Record<string, unknown> | undefined)?.[k.slice(9)] : (before as Record<string, unknown> | null)?.[k]])),
    newValue: 'logo' in set ? { ...set, logo: set.logo ? '[new logo uploaded]' : '[logo removed]' } : set,
  });
  return { ok: true };
});
