import 'server-only';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { ApiError, errorResponse } from './api';
import { connectDb } from './db';
import { nextSequence } from './sequence';
import { BRANCH_COOKIE, createSessionToken, resolveSession, SESSION_COOKIE, sessionCookieOptions, type ResolvedSession } from './session';
import { BUSINESS_TYPES } from '@/lib/access';
import { rs } from '@/lib/money';
import { BILLING_DURATIONS, DURATION_LABEL, periodLines, renewedEnd, subscriptionInvoiceNo, type BillingDuration } from '@/lib/subscription';
import { pkDate } from '@/lib/tz';
import { AuditLog } from '@/models/AuditLog';
import { Branch } from '@/models/Branch';
import { Business, type BusinessDoc } from '@/models/Business';
import { SubscriptionEntry, SubscriptionInvoice } from '@/models/Subscription';
import { User } from '@/models/User';

/** Counter scope for platform-wide numbers (CF-INV-0001). */
const PLATFORM_ID = new mongoose.Types.ObjectId('000000000000000000000000');

type AdminHandler = (req: Request, admin: ResolvedSession, params: Record<string, string>) => Promise<unknown>;

/** Super-admin route wrapper (Codegater only). */
export function withAdmin(handler: AdminHandler) {
  return async (req: Request, route: { params: Promise<Record<string, string>> }): Promise<Response> => {
    try {
      const session = await resolveSession();
      if (!session) throw new ApiError(401, 'Please log in again.');
      if (session.user.role !== 'super_admin') throw new ApiError(403, 'Super admin only.');
      const result = await handler(req, session, route?.params ? await route.params : {});
      return result instanceof Response ? result : Response.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

async function audit(admin: ResolvedSession, businessId: mongoose.Types.ObjectId, action: string, label: string, newValue?: unknown, reason?: string) {
  await AuditLog.create({ businessId, userId: admin.user.id, userName: admin.user.name, userRole: 'super_admin', action, entity: 'Business', entityId: String(businessId), entityLabel: label, newValue, reason });
}

async function loadTenant(id: string) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid tenant.');
  const b = await Business.findById(id);
  if (!b) throw new ApiError(404, 'Tenant not found.');
  return b;
}

/* ── Tenants ─────────────────────────────────────────────── */

export async function listTenants() {
  await connectDb();
  const [businesses, users] = await Promise.all([
    Business.find().sort({ createdAt: -1 }).lean(),
    User.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { businessId: { $exists: true } } }, { $group: { _id: '$businessId', n: { $sum: 1 } } }]),
  ]);
  return businesses.map((b) => ({
    _id: String(b._id),
    name: b.name,
    slug: b.slug,
    type: b.type,
    phone: b.phone,
    isActive: b.isActive,
    subscription: b.subscription,
    users: users.find((u) => String(u._id) === String(b._id))?.n ?? 0,
    createdAt: (b as { createdAt?: Date }).createdAt,
  }));
}

const slugRx = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().regex(slugRx, 'slug: small letters, numbers and dashes').max(60),
  type: z.enum(BUSINESS_TYPES),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
  ownerName: z.string().trim().min(2).max(80),
  ownerEmail: z.string().trim().toLowerCase().email(),
  /** First password; the owner changes it after logging in. */
  ownerPassword: z.string().min(8).max(100),
  plan: z.enum(['trial', 'premium']).default('trial'),
  trialDays: z.coerce.number().int().min(0).max(90).default(14),
});

/** Type is fixed at creation (handover 6.19). Makes the business, main branch and owner login. */
export async function createTenant(admin: ResolvedSession, input: z.infer<typeof createTenantSchema>) {
  await connectDb();
  if (await Business.exists({ slug: input.slug })) throw new ApiError(409, 'This slug is taken.');
  if (await User.exists({ email: input.ownerEmail })) throw new ApiError(409, 'A user with this email already exists.');
  const end = new Date();
  end.setUTCDate(end.getUTCDate() + input.trialDays);
  const business = await Business.create({
    name: input.name,
    slug: input.slug,
    type: input.type,
    phone: input.phone,
    address: input.address,
    subscription: { plan: input.plan, startDate: new Date(), endDate: input.plan === 'trial' ? end : undefined },
  });
  try {
    const branch = await Branch.create({ businessId: business._id, name: 'Main Branch', isMain: true });
    await User.create({
      businessId: business._id,
      branchId: branch._id,
      name: input.ownerName,
      email: input.ownerEmail,
      passwordHash: await bcrypt.hash(input.ownerPassword, 10),
      role: 'owner',
    });
  } catch (err) {
    // Don't leave a half-made tenant behind.
    await Branch.deleteMany({ businessId: business._id });
    await Business.deleteOne({ _id: business._id });
    throw err;
  }
  await audit(admin, business._id, 'tenant.create', business.name, { type: input.type, plan: input.plan, owner: input.ownerEmail });
  return { _id: String(business._id) };
}

export async function tenantDetail(id: string) {
  await connectDb();
  const b = await loadTenant(id);
  const [invoices, entries, owners] = await Promise.all([
    SubscriptionInvoice.find({ businessId: b._id }).sort({ createdAt: -1 }).limit(100).lean(),
    SubscriptionEntry.find({ businessId: b._id }).sort({ createdAt: -1 }).limit(200).lean(),
    User.find({ businessId: b._id, role: 'owner' }).select('name email isActive lastLoginAt').lean(),
  ]);
  const pricing = periodLines(pricingOf(b.toObject() as BusinessDoc));
  return { tenant: b.toObject(), invoices, entries, owners, nextPeriod: pricing };
}

function pricingOf(b: BusinessDoc) {
  const s = b.subscription ?? {};
  return {
    standardAmount: s.standardAmount ?? 0,
    addOns: (s.addOns ?? []).map((a) => ({ label: a.label ?? '', monthly: a.monthly ?? 0 })),
    monthlyDiscount: s.monthlyDiscount ?? 0,
    customAmount: s.customAmount ?? 0,
    billingDuration: (s.billingDuration ?? 'monthly') as BillingDuration,
  };
}

export const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
  subscription: z
    .object({
      plan: z.enum(['trial', 'premium']),
      billingDuration: z.enum(BILLING_DURATIONS),
      standardAmount: z.coerce.number().min(0).max(10_000_000),
      monthlyDiscount: z.coerce.number().min(0).max(10_000_000),
      customAmount: z.coerce.number().min(0).max(100_000_000),
      addOns: z.array(z.object({ label: z.string().trim().min(1).max(60), monthly: z.coerce.number().min(0).max(10_000_000) })).max(20),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      setupPrice: z.coerce.number().min(0).max(100_000_000),
      setupAdvance: z.coerce.number().min(0).max(100_000_000),
    })
    .optional(),
});

/** Plan, pricing, activate / suspend. Type never changes. */
export async function updateTenant(admin: ResolvedSession, id: string, input: z.infer<typeof updateTenantSchema>) {
  await connectDb();
  const b = await loadTenant(id);
  const before = { isActive: b.isActive, subscription: { ...(b.toObject().subscription ?? {}) } };
  if (input.isActive === false && b.isActive && !input.reason) throw new ApiError(400, 'Write why the account is being suspended.');
  if (input.name) b.name = input.name;
  if (input.phone !== undefined) b.phone = input.phone;
  if (input.address !== undefined) b.address = input.address;
  if (input.isActive !== undefined) b.isActive = input.isActive;
  if (input.subscription) {
    const s = input.subscription;
    Object.assign(b.subscription!, {
      plan: s.plan,
      billingDuration: s.billingDuration,
      standardAmount: rs(s.standardAmount),
      monthlyDiscount: rs(s.monthlyDiscount),
      customAmount: rs(s.customAmount),
      addOns: s.addOns.map((a) => ({ label: a.label, monthly: rs(a.monthly) })),
      setupPrice: rs(s.setupPrice),
      setupAdvance: rs(s.setupAdvance),
      ...(s.endDate ? { endDate: new Date(`${s.endDate}T23:59:59+05:00`) } : {}),
    });
    b.subscription!.billingAmount = periodLines(pricingOf(b.toObject() as BusinessDoc)).total;
    b.markModified('subscription');
  }
  await b.save();
  const action = input.isActive === false && before.isActive ? 'tenant.suspend' : input.isActive === true && !before.isActive ? 'tenant.activate' : 'tenant.update';
  await audit(admin, b._id, action, b.name, { isActive: b.isActive, subscription: input.subscription }, input.reason);
  return { ok: true };
}

/* ── Invoices (two-step) ─────────────────────────────────── */

export const invoiceSchema = z.object({ payBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), note: z.string().trim().max(300).optional() });

/** Step 1: "Send invoice" creates a DUE invoice. Nothing is charged yet. */
export async function sendInvoice(admin: ResolvedSession, id: string, input: z.infer<typeof invoiceSchema>) {
  await connectDb();
  const b = await loadTenant(id);
  const s = b.subscription!;
  if (s.pendingInvoice) {
    const open = await SubscriptionInvoice.findOne({ invoiceNumber: s.pendingInvoice, status: 'due' }).lean();
    if (open) return open;
  }
  const pricing = pricingOf(b.toObject() as BusinessDoc);
  const { lines, total } = periodLines(pricing);
  if (total < 1) throw new ApiError(400, 'Set the plan price (or a custom amount) first.');
  const period = renewedEnd(s.endDate, pricing.billingDuration);
  const n = await nextSequence(PLATFORM_ID, 'subscription_invoice');
  const payBy = input.payBy ?? pkDate(new Date(Date.now() + 7 * 86400000));
  const inv = await SubscriptionInvoice.create({
    businessId: b._id,
    number: n,
    invoiceNumber: subscriptionInvoiceNo(n),
    billingDuration: pricing.billingDuration,
    lines,
    periodAmount: total,
    previousBalance: rs(s.outstandingBalance ?? 0),
    totalDue: total + rs(s.outstandingBalance ?? 0),
    payBy,
    periodFrom: period.from,
    periodTo: period.to,
    note: input.note,
    byName: admin.user.name,
  });
  s.pendingInvoice = inv.invoiceNumber;
  b.markModified('subscription');
  await b.save();
  await audit(admin, b._id, 'subscription.invoice', `${inv.invoiceNumber} · ${b.name}`, { total: inv.totalDue, payBy });
  return inv.toObject();
}

export const renewSchema = z.object({
  amount: z.coerce.number().min(0).max(100_000_000),
  method: z.enum(['cash', 'bank', 'easypaisa', 'jazzcash', 'cheque']),
  note: z.string().trim().max(300).optional(),
});

/**
 * Step 2: "Renew / record payment". Charges the period, records what was paid,
 * extends the end date, and marks the SAME invoice number PAID or PARTIALLY PAID.
 * Unpaid part stays as outstanding balance (carried to the next invoice).
 */
export async function renew(admin: ResolvedSession, id: string, input: z.infer<typeof renewSchema>) {
  await connectDb();
  const b = await loadTenant(id);
  const s = b.subscription!;
  let inv = s.pendingInvoice ? await SubscriptionInvoice.findOne({ invoiceNumber: s.pendingInvoice, status: 'due' }) : null;
  if (!inv) {
    await sendInvoice(admin, id, {});
    const fresh = await Business.findById(b._id).lean();
    inv = await SubscriptionInvoice.findOne({ invoiceNumber: fresh?.subscription?.pendingInvoice, status: 'due' });
    if (!inv) throw new ApiError(500, 'Could not make the invoice.');
    b.subscription!.pendingInvoice = fresh?.subscription?.pendingInvoice;
  }
  const paid = rs(input.amount);
  const totalDue = rs(inv.periodAmount) + rs(s.outstandingBalance ?? 0);
  if (paid > totalDue) throw new ApiError(400, `Only Rs. ${totalDue} is due on ${inv.invoiceNumber}.`);
  await SubscriptionEntry.create({ businessId: b._id, kind: 'charge', amount: inv.periodAmount, invoiceNumber: inv.invoiceNumber, note: `Subscription ${DURATION_LABEL[(inv.billingDuration ?? 'monthly') as BillingDuration]}`, byName: admin.user.name });
  if (paid > 0) await SubscriptionEntry.create({ businessId: b._id, kind: 'payment', amount: paid, invoiceNumber: inv.invoiceNumber, method: input.method, note: input.note, byName: admin.user.name });
  inv.previousBalance = rs(s.outstandingBalance ?? 0);
  inv.totalDue = totalDue;
  inv.paidAmount = paid;
  inv.status = paid >= totalDue ? 'paid' : 'partially_paid';
  inv.method = input.method;
  inv.paidAt = new Date();
  // Period runs from the later of today and the current end date.
  const period = renewedEnd(s.endDate, (inv.billingDuration ?? 'monthly') as BillingDuration);
  inv.periodFrom = period.from;
  inv.periodTo = period.to;
  await inv.save();
  s.outstandingBalance = totalDue - paid;
  s.endDate = period.to;
  if (!s.startDate) s.startDate = period.from;
  s.pendingInvoice = undefined;
  b.isActive = true;
  b.markModified('subscription');
  await b.save();
  await audit(admin, b._id, 'subscription.renew', `${inv.invoiceNumber} · ${b.name}`, { paid, totalDue, endDate: period.to, method: input.method });
  return inv.toObject();
}

/* ── Impersonation ───────────────────────────────────────── */

export const impersonateSchema = z.object({ reason: z.string().trim().min(3).max(300) });

/** Logs the super admin in as the tenant's owner (support). Audited on the tenant. */
export async function impersonate(admin: ResolvedSession, id: string, input: z.infer<typeof impersonateSchema>) {
  await connectDb();
  const b = await loadTenant(id);
  if (!b.isActive) throw new ApiError(400, 'Activate the account first.');
  const owner = await User.findOne({ businessId: b._id, role: 'owner', isActive: true }).select('+passwordChangedAt');
  if (!owner) throw new ApiError(404, 'This tenant has no active owner login.');
  await audit(admin, b._id, 'tenant.impersonate', b.name, { as: owner.email }, input.reason);
  const token = await createSessionToken(String(owner._id), owner.passwordChangedAt?.getTime() ?? 0);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, await sessionCookieOptions());
  store.delete(BRANCH_COOKIE);
  return { ok: true, redirect: '/dashboard' };
}
