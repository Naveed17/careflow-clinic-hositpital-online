import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import { z } from 'zod';
import { zMobile, zCnic } from '@/lib/pk';
import { ApiError, type ApiContext } from './api';
import { writeAudit } from './audit';
import { recordCash } from './ledger';
import { nextSequence, SEQ } from './sequence';
import { withTransaction } from './tx';
import { syncAdmissionEarnings } from './commission';
import { checkRefundLimit } from './limits';
import { isCovered, loadPanel, syncClaim } from './payers';
import { panelPrice } from '@/lib/payers';
import { CarePackage } from '@/models/Payer';
import { createOrdersForAdmission, cancelOrders } from './lab';
import { Admission, type AdmissionDoc } from '@/models/Admission';
import { Bed, Ward, type BedDoc, type WardDoc } from '@/models/Ward';
import { OtRoom, Procedure } from '@/models/Procedure';
import { Patient } from '@/models/Patient';
import { Doctor } from '@/models/Doctor';
import { Service } from '@/models/Service';
import { DiagnosticOrder } from '@/models/DiagnosticOrder';
import { Indent } from '@/models/Nursing';
import { Sale } from '@/models/Sale';
import { rs, PAYMENT_METHODS, type PaymentMethod } from '@/lib/money';
import { pkDate } from '@/lib/tz';
import { ageLabel } from '@/lib/opd';
import {
  BED_STATUSES,
  DISCHARGE_CONDITIONS,
  DISCHARGE_TYPES,
  TRIAGE,
  admissionBill,
  admissionNo,
  erNo,
  roomCharges,
  type RoomRule,
} from '@/lib/ipd';

const oid = z.string().refine((v) => mongoose.isValidObjectId(v), 'invalid id');
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);
const money = z.coerce.number().min(0).max(100_000_000);
const isId = (x: mongoose.Types.ObjectId | undefined | null): x is mongoose.Types.ObjectId => Boolean(x);
const IPD_RECEIPT_SEQ = 'ipd_receipt';

/** Plain view for commission sync (mongoose subdocs must not be spread). */
function earningView(a: AdmissionDoc) {
  return {
    _id: a._id,
    status: a.status,
    label: admissionLabel(a),
    doctorId: a.doctorId,
    patientSnapshot: { name: a.patientSnapshot.name },
    payer: a.payer ? { type: a.payer.type } : undefined,
    discharge: { creditAmount: a.discharge?.creditAmount },
    charges: a.charges.map((c) => ({ _id: c._id, kind: c.kind, label: c.label, doctorId: c.doctorId, serviceId: c.serviceId, price: c.price, discount: c.discount, refunds: c.refunds.map((r) => ({ amount: r.amount })) })),
  };
}

export function admissionLabel(a: Pick<AdmissionDoc, 'kind' | 'admissionNumber' | 'erNumber'>): string {
  return a.admissionNumber ? admissionNo(a.admissionNumber) : erNo(a.erNumber);
}

function requireSetup(ctx: ApiContext) {
  if (!['owner', 'manager'].includes(ctx.user.role)) throw new ApiError(403, 'Only the owner or manager can change wards and beds.');
}

/* ══ Setup: wards, beds, OT rooms ══════════════════════════ */

export const wardSchema = z.object({
  name: z.string().trim().min(2).max(60),
  rateType: z.enum(['daily', 'hourly']),
  rate: money,
  isEmergency: z.boolean().default(false),
  isActive: z.boolean().default(true),
  /** On create: how many beds to add ("Bed 1…N" / "Bay 1…N"). */
  bedCount: z.coerce.number().int().min(0).max(200).optional(),
});

export async function saveWard(ctx: ApiContext, input: z.infer<typeof wardSchema>, id?: string) {
  requireSetup(ctx);
  const data = { name: input.name, rateType: input.rateType, rate: rs(input.rate), isEmergency: input.isEmergency, isActive: input.isActive };
  try {
    const ward = id
      ? await Ward.findOneAndUpdate({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }, data, { new: true })
      : await Ward.create({ businessId: ctx.businessId, branchId: ctx.branchId, ...data });
    if (!ward) throw new ApiError(404, 'Ward not found.');
    if (!id && input.bedCount) {
      const prefix = input.isEmergency ? 'Bay' : 'Bed';
      await Bed.insertMany(
        Array.from({ length: input.bedCount }, (_, i) => ({ businessId: ctx.businessId, branchId: ctx.branchId, wardId: ward._id, name: `${prefix} ${i + 1}` })),
      );
    }
    await writeAudit(ctx, { action: id ? 'ward.update' : 'ward.create', entity: 'Ward', entityId: String(ward._id), entityLabel: ward.name, newValue: { ...data, beds: input.bedCount } });
    return ward;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'A ward or bed with this name already exists.');
    throw err;
  }
}

export const bedSchema = z.object({ wardId: oid, name: z.string().trim().min(1).max(30), isActive: z.boolean().default(true) });

export async function saveBed(ctx: ApiContext, input: z.infer<typeof bedSchema>, id?: string) {
  requireSetup(ctx);
  if (!(await Ward.exists({ _id: input.wardId, businessId: ctx.businessId, branchId: ctx.branchId }))) throw new ApiError(400, 'Ward not found.');
  try {
    if (id) {
      const bed = await Bed.findOne({ _id: id, businessId: ctx.businessId });
      if (!bed) throw new ApiError(404, 'Bed not found.');
      if (bed.status === 'occupied' && (!input.isActive || String(bed.wardId) !== input.wardId)) throw new ApiError(400, 'This bed has a patient. Move them first.');
      bed.set(input);
      await bed.save();
      return bed;
    }
    return await Bed.create({ businessId: ctx.businessId, branchId: ctx.branchId, ...input });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'This ward already has a bed with that name.');
    throw err;
  }
}

export const otRoomSchema = z.object({ name: z.string().trim().min(2).max(40), unit: z.enum(['ot', 'minor_ot', 'cath_lab', 'dialysis', 'derm']).default('ot'), isActive: z.boolean().default(true) });

export async function saveOtRoom(ctx: ApiContext, input: z.infer<typeof otRoomSchema>, id?: string) {
  requireSetup(ctx);
  try {
    const room = id
      ? await OtRoom.findOneAndUpdate({ _id: id, businessId: ctx.businessId }, input, { new: true })
      : await OtRoom.create({ businessId: ctx.businessId, branchId: ctx.branchId, ...input });
    if (!room) throw new ApiError(404, 'Room not found.');
    return room;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError(409, 'A room with this name already exists.');
    throw err;
  }
}

/* ══ Bed board ═════════════════════════════════════════════ */

export async function bedBoard(ctx: ApiContext) {
  const [wards, beds, admitted, otRooms] = await Promise.all([
    Ward.find({ businessId: ctx.businessId, branchId: ctx.branchId }).sort({ isEmergency: -1, name: 1 }).lean(),
    Bed.find({ businessId: ctx.businessId, branchId: ctx.branchId }).sort({ name: 1 }).lean(),
    Admission.find({ businessId: ctx.businessId, branchId: ctx.branchId, status: 'admitted' })
      .select('kind admissionNumber erNumber patientSnapshot doctorId admittedAt triage stays')
      .lean(),
    OtRoom.find({ businessId: ctx.businessId, branchId: ctx.branchId }).sort({ name: 1 }).lean(),
  ]);
  const doctors = new Map(
    (await Doctor.find({ _id: { $in: admitted.map((a) => a.doctorId).filter(isId) } }).select('name').lean()).map((d) => [String(d._id), d.name]),
  );
  const byAdm = new Map(admitted.map((a) => [String(a._id), a]));
  const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  return {
    wards: wards.map((w) => ({
      ...w,
      beds: beds
        .filter((b) => b.wardId.equals(w._id))
        .sort((a, b) => natural(a.name, b.name))
        .map((b) => {
          const a = b.admissionId ? byAdm.get(String(b.admissionId)) : undefined;
          return {
            ...b,
            occupant: a
              ? {
                  admissionId: String(a._id),
                  number: admissionLabel(a),
                  kind: a.kind,
                  patient: a.patientSnapshot.name,
                  age: a.patientSnapshot.age,
                  gender: a.patientSnapshot.gender,
                  since: a.stays.at(-1)?.from ?? a.admittedAt,
                  admittedAt: a.admittedAt,
                  doctor: a.doctorId ? (doctors.get(String(a.doctorId)) ?? null) : null,
                  triage: a.triage ?? null,
                }
              : null,
          };
        }),
    })),
    otRooms,
  };
}

export const bedStatusSchema = z.object({
  status: z.enum(['available', 'reserved', 'cleaning', 'maintenance']),
  reservedName: text(80),
  reservedReason: text(160),
});

/** Manual bed changes from the board. "occupied" only happens through admit/transfer. */
export async function setBedStatus(ctx: ApiContext, id: string, input: z.infer<typeof bedStatusSchema>) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid bed.');
  const bed = await Bed.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId });
  if (!bed) throw new ApiError(404, 'Bed not found.');
  if (bed.status === 'occupied') throw new ApiError(400, 'This bed has a patient.');
  if (input.status === 'reserved' && !input.reservedName) throw new ApiError(400, 'Write who the bed is reserved for.');
  const before = bed.status;
  bed.status = input.status;
  bed.reservedFor = input.status === 'reserved' ? { name: input.reservedName, reason: input.reservedReason, at: new Date() } : undefined;
  await bed.save();
  await writeAudit(ctx, { action: 'bed.status', entity: 'Bed', entityId: String(bed._id), entityLabel: bed.name, oldValue: before, newValue: input.status, reason: input.reservedReason });
  return bed;
}

/* ══ Helpers ═══════════════════════════════════════════════ */

export async function loadAdmission(ctx: ApiContext, id: string, session?: ClientSession) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid admission.');
  const adm = await Admission.findOne({ _id: id, businessId: ctx.businessId, branchId: ctx.branchId }).session(session ?? null);
  if (!adm) throw new ApiError(404, 'Admission not found.');
  return adm;
}

export function assertOpen(adm: AdmissionDoc) {
  if (adm.status === 'discharged') throw new ApiError(400, 'This patient is already discharged.');
}

/** Take a free bed (atomically). Reserved beds can be used by the counter on purpose. */
async function occupyBed(ctx: ApiContext, bedId: string, admissionId: mongoose.Types.ObjectId, wantEmergency: boolean, session?: ClientSession) {
  const bed = await Bed.findOne({ _id: bedId, businessId: ctx.businessId, branchId: ctx.branchId, isActive: true }).session(session ?? null).lean<BedDoc>();
  if (!bed) throw new ApiError(404, 'Bed not found.');
  const ward = await Ward.findById(bed.wardId).session(session ?? null).lean<WardDoc>();
  if (!ward || !ward.isActive) throw new ApiError(400, 'Ward not found.');
  if (ward.isEmergency !== wantEmergency) {
    throw new ApiError(400, wantEmergency ? 'Pick an ER bay (Emergency ward).' : 'ER bays are for emergency patients. Pick a ward bed.');
  }
  const taken = await Bed.findOneAndUpdate(
    { _id: bed._id, status: { $in: ['available', 'reserved'] } },
    { $set: { status: 'occupied', admissionId }, $unset: { reservedFor: 1 } },
    { new: true, session },
  ).lean();
  if (!taken) throw new ApiError(409, `${bed.name} is not free (${bed.status}).`);
  return { bed, ward };
}

/** Free a bed after discharge / transfer: Available, or Cleaning (setting bedAfterDischarge). */
async function releaseBed(ctx: ApiContext, bedId: mongoose.Types.ObjectId, session?: ClientSession) {
  const next = ctx.business.settings?.bedAfterDischarge === 'cleaning' ? 'cleaning' : 'available';
  await Bed.updateOne({ _id: bedId }, { $set: { status: next }, $unset: { admissionId: 1 } }, { session });
}

function snapshot(p: { name: string; mrNumber: number; guardianRelation?: string; guardianName?: string; age?: number; ageUnit?: string; gender?: string; phone?: string }) {
  return {
    name: p.name,
    mrNumber: p.mrNumber,
    guardian: p.guardianRelation && p.guardianName ? `${p.guardianRelation} ${p.guardianName}` : undefined,
    age: ageLabel(p),
    gender: p.gender,
    phone: p.phone,
  };
}

async function takePayment(
  ctx: ApiContext,
  adm: AdmissionDoc & mongoose.Document,
  kind: 'advance' | 'deposit' | 'final' | 'returned',
  amount: number,
  method: PaymentMethod,
  session: ClientSession | undefined,
  note?: string,
) {
  amount = rs(amount);
  if (amount <= 0) return;
  const receiptNumber = await nextSequence(ctx.businessId, IPD_RECEIPT_SEQ, { session });
  adm.payments.push({ kind, amount, method, receiptNumber, at: new Date(), by: ctx.user.id, byName: ctx.user.name, note } as never);
  if (method === 'credit') {
    // Khata: the unpaid amount moves to the patient's credit balance.
    await Patient.updateOne({ _id: adm.patientId, businessId: ctx.businessId }, { $inc: { 'credit.currentBalance': kind === 'returned' ? -amount : amount } }, { session });
  }
  await recordCash(
    ctx,
    {
      direction: kind === 'returned' ? 'out' : 'in',
      amount,
      method,
      category: method === 'credit' ? 'credit' : adm.kind === 'er' && !adm.admissionNumber ? 'er' : 'ipd',
      kind: `ipd_${kind}`,
      source: { model: 'Admission', id: adm._id, label: admissionLabel(adm) },
      patientId: adm.patientId,
      doctorId: adm.doctorId,
      departmentId: adm.departmentId,
      note,
    },
    session,
  );
  return receiptNumber;
}

function checkDiscount(ctx: ApiContext, price: number, discount: number, what: string) {
  if (discount <= 0) return;
  if (discount > price) throw new ApiError(400, `${what}: discount is more than the price.`);
  ctx.require('canApplyDiscount');
  const max = ctx.session.sessionUser.permissions.maxDiscountPercent;
  if (price > 0 && (discount / price) * 100 > max + 0.001) throw new ApiError(403, `${what}: you can give at most ${max}% discount.`);
}

/** Live bill: room from stays (hospital rule) + charge lines + payments. */
export function billOf(ctx: Pick<ApiContext, 'business'>, adm: AdmissionDoc, now = new Date()) {
  const rule = (ctx.business.settings?.roomChargeRule ?? 'per24h') as RoomRule;
  const end = adm.discharge?.at ? new Date(adm.discharge.at) : now;
  const room = roomCharges(
    // Copy fields one by one: spreading a Mongoose subdocument loses them.
    adm.stays.map((s) => ({ wardName: s.wardName, bedName: s.bedName, rateType: s.rateType, rate: s.rate, from: s.from, to: s.to ?? end })),
    rule,
    end,
  );
  const pkg = adm.package?.packageId ? { name: adm.package.name ?? 'Package', price: adm.package.price ?? 0, roomDays: adm.package.roomDays ?? 0 } : null;
  const bill = admissionBill(
    { charges: adm.charges, payments: adm.payments, discount: adm.discount?.amount ?? 0, payerType: adm.payer?.type ?? 'cash', coPayPercent: adm.payer?.coPayPercent, package: pkg },
    room,
  );
  return { ...bill, roomLines: room };
}

/* ══ Admit (IPD) ═══════════════════════════════════════════ */

const payerSchema = z
  .object({ type: z.enum(['cash', 'govt_card', 'panel']).default('cash'), cnic: zCnic, region: text(30), payerId: text(30), memberNo: text(40) })
  .default({ type: 'cash', cnic: undefined, region: undefined, payerId: undefined, memberNo: undefined });

/** Payer stored on the admission (phase 5 adds corporate panels / insurance with co-pay). */
async function admissionPayer(ctx: ApiContext, payer: z.infer<typeof payerSchema>, patientCnic?: string) {
  if (payer.type === 'govt_card') return { type: 'govt_card' as const, scheme: ctx.business.settings?.govtCardSchemeName || 'Sehat Card', cnic: payer.cnic || patientCnic, region: payer.region };
  if (payer.type === 'panel') {
    const panel = await loadPanel(ctx, payer.payerId, 'ipd');
    return { type: 'panel' as const, scheme: panel.name, payerId: panel._id, coPayPercent: panel.coPayPercent, memberNo: payer.memberNo };
  }
  return { type: 'cash' as const };
}
const advanceSchema = z.object({ amount: money.default(0), method: z.enum(PAYMENT_METHODS).default('cash') }).default({ amount: 0, method: 'cash' });

export const admitSchema = z.object({
  patientId: oid,
  departmentId: oid.optional(),
  doctorId: oid,
  bedId: oid,
  payer: payerSchema,
  advance: advanceSchema,
  complaint: text(500),
  diagnosis: text(300),
  attendant: z.object({ name: text(80), relation: text(40), phone: zMobile }).optional(),
});

function checkGovt(ctx: ApiContext, payer: z.infer<typeof payerSchema>, patientCnic?: string) {
  if (payer.type !== 'govt_card') return;
  if (!ctx.business.settings?.govtCardIpd) throw new ApiError(400, 'Govt card is not turned on for admissions in Settings.');
  const cnic = (payer.cnic || patientCnic || '').replace(/\D/g, '');
  if (cnic.length !== 13) throw new ApiError(400, 'Govt card needs the patient’s 13-digit CNIC.');
}

export async function admit(ctx: ApiContext, input: z.infer<typeof admitSchema>) {
  const patient = await Patient.findOne({ _id: input.patientId, businessId: ctx.businessId, isDeleted: false }).lean();
  if (!patient) throw new ApiError(404, 'Patient not found.');
  const doctor = await Doctor.findOne({ _id: input.doctorId, businessId: ctx.businessId, isActive: true }).lean();
  if (!doctor) throw new ApiError(404, 'Doctor not found.');
  checkGovt(ctx, input.payer, patient.cnic);
  if (await Admission.exists({ businessId: ctx.businessId, patientId: patient._id, status: 'admitted' })) {
    throw new ApiError(409, 'This patient is already admitted. Open their admission instead.');
  }
  const isGovt = input.payer.type === 'govt_card';

  const adm = await withTransaction(async (session) => {
    const _id = new mongoose.Types.ObjectId();
    const { bed, ward } = await occupyBed(ctx, input.bedId, _id, false, session);
    const admissionNumber = await nextSequence(ctx.businessId, SEQ.admission, { session });
    const [doc] = await Admission.create(
      [
        {
          _id,
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          kind: 'ipd',
          admissionNumber,
          patientId: patient._id,
          patientSnapshot: snapshot(patient),
          doctorId: doctor._id,
          departmentId: input.departmentId ?? doctor.departmentId,
          complaint: input.complaint,
          diagnosis: input.diagnosis,
          admittedAt: new Date(),
          stays: [{ bedId: bed._id, wardId: ward._id, wardName: ward.name, bedName: bed.name, rateType: ward.rateType, rate: ward.rate, from: new Date() }],
          payer: await admissionPayer(ctx, input.payer, patient.cnic),
          attendant: input.attendant,
          createdBy: ctx.user.id,
        },
      ],
      { session },
    );
    if (!isGovt && input.advance.amount > 0) await takePayment(ctx, doc, 'advance', input.advance.amount, input.advance.method, session);
    await doc.save({ session });
    return doc;
  });
  await writeAudit(ctx, { action: 'admission.admit', entity: 'Admission', entityId: String(adm._id), entityLabel: `${admissionLabel(adm)} · ${patient.name}`, newValue: { bed: adm.stays[0]?.bedName, advance: input.advance.amount } });
  // OT cases booked before admission now bill to this admission.
  await Procedure.updateMany(
    { businessId: ctx.businessId, patientId: patient._id, status: 'booked', admissionId: null, tokenId: null },
    { $set: { admissionId: adm._id, admissionLabel: admissionLabel(adm) } },
  );
  return adm;
}

/* ══ Emergency ═════════════════════════════════════════════ */

export const erSchema = z.object({
  patientId: oid.optional(),
  /** Quick register when the patient is new (handover 6.8: name, guardian, phone). */
  newPatient: z
    .object({
      name: z.string().trim().min(2).max(80),
      guardianRelation: z.enum(['S/O', 'D/O', 'W/O', 'B/O']).optional(),
      guardianName: text(80),
      phone: zMobile,
      age: z.coerce.number().int().min(0).max(150).optional(),
      gender: z.enum(['male', 'female', 'other']).optional(),
    })
    .optional(),
  triage: z.enum(TRIAGE),
  complaint: text(500),
  bedId: oid,
  doctorId: oid.optional(),
  vitals: z
    .object({ bp: text(20), pulse: z.coerce.number().optional(), temp: z.coerce.number().optional(), spo2: z.coerce.number().optional(), resp: z.coerce.number().optional(), sugar: z.coerce.number().optional() })
    .optional(),
  payer: payerSchema,
  advance: advanceSchema,
});

export async function registerEr(ctx: ApiContext, input: z.infer<typeof erSchema>) {
  let patient = input.patientId ? await Patient.findOne({ _id: input.patientId, businessId: ctx.businessId, isDeleted: false }).lean() : null;
  if (input.patientId && !patient) throw new ApiError(404, 'Patient not found.');
  if (!patient && !input.newPatient) throw new ApiError(400, 'Pick a patient or type the name.');
  if (patient && (await Admission.exists({ businessId: ctx.businessId, patientId: patient._id, status: 'admitted' }))) {
    throw new ApiError(409, 'This patient is already in the hospital.');
  }
  checkGovt(ctx, input.payer, patient?.cnic);
  const isGovt = input.payer.type === 'govt_card';
  const erFee = rs(ctx.business.settings?.erFee ?? 0);

  const adm = await withTransaction(async (session) => {
    if (!patient) {
      const np = input.newPatient!;
      const mrNumber = await nextSequence(ctx.businessId, SEQ.mr, { start: ctx.business.settings?.mrNumberStart ?? 1, session });
      const [created] = await Patient.create(
        [{ businessId: ctx.businessId, mrNumber, ...np, phone: np.phone?.replace(/\D/g, '') || undefined, credit: { currentBalance: 0 }, createdBy: ctx.user.id }],
        { session },
      );
      patient = created.toObject();
    }
    const _id = new mongoose.Types.ObjectId();
    const { bed, ward } = await occupyBed(ctx, input.bedId, _id, true, session);
    const erNumber = await nextSequence(ctx.businessId, SEQ.er, { session });
    const [doc] = await Admission.create(
      [
        {
          _id,
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          kind: 'er',
          erNumber,
          patientId: patient!._id,
          patientSnapshot: snapshot(patient!),
          doctorId: input.doctorId,
          triage: input.triage,
          complaint: input.complaint,
          admittedAt: new Date(),
          stays: [{ bedId: bed._id, wardId: ward._id, wardName: ward.name, bedName: bed.name, rateType: ward.rateType, rate: ward.rate, from: new Date() }],
          payer: await admissionPayer(ctx, input.payer, patient!.cnic),
          // One-time ER fee as a service line (handover 6.8).
          charges: erFee > 0 ? [{ kind: 'er_fee', label: 'ER fee', price: erFee, discount: 0, payerShare: isGovt ? 'scheme' : 'patient', refunds: [], addedBy: ctx.user.id, addedByName: ctx.user.name }] : [],
          vitals: input.vitals ? [{ ...input.vitals, at: new Date(), by: ctx.user.id, byName: ctx.user.name }] : [],
          createdBy: ctx.user.id,
        },
      ],
      { session },
    );
    if (!isGovt && input.advance.amount > 0) await takePayment(ctx, doc, 'advance', input.advance.amount, input.advance.method, session);
    await doc.save({ session });
    return doc;
  });
  await writeAudit(ctx, { action: 'admission.er_register', entity: 'Admission', entityId: String(adm._id), entityLabel: `${admissionLabel(adm)} · ${adm.patientSnapshot.name}`, newValue: { triage: input.triage, bay: adm.stays[0]?.bedName } });
  return adm;
}

/* ══ Transfer & convert ════════════════════════════════════ */

export const moveSchema = z.object({ bedId: oid, reason: text(200) });

/** Bed transfer. Each stay keeps its own rate. ER → ward is "Convert to IPD", not a transfer. */
export async function transfer(ctx: ApiContext, id: string, input: z.infer<typeof moveSchema>) {
  const result = await withTransaction(async (session) => {
    const adm = await loadAdmission(ctx, id, session);
    assertOpen(adm);
    const current = adm.stays.at(-1);
    if (!current) throw new ApiError(400, 'No current bed.');
    if (String(current.bedId) === input.bedId) throw new ApiError(400, 'Already in this bed.');
    const isErNow = adm.kind === 'er' && !adm.admissionNumber;
    const { bed, ward } = await occupyBed(ctx, input.bedId, adm._id, isErNow, session);
    const now = new Date();
    current.to = now;
    adm.stays.push({ bedId: bed._id, wardId: ward._id, wardName: ward.name, bedName: bed.name, rateType: ward.rateType, rate: ward.rate, from: now } as never);
    await adm.save({ session });
    await releaseBed(ctx, current.bedId, session);
    return { adm, from: `${current.wardName} · ${current.bedName}`, to: `${ward.name} · ${bed.name}` };
  });
  await writeAudit(ctx, { action: 'admission.transfer', entity: 'Admission', entityId: String(result.adm._id), entityLabel: admissionLabel(result.adm), oldValue: result.from, newValue: result.to, reason: input.reason });
  return result.adm;
}

export const convertSchema = z.object({ bedId: oid, doctorId: oid.optional(), departmentId: oid.optional(), diagnosis: text(300) });

/** ER → IPD: same record and bill, gets an ADM number ("via ER-0001"), moves to a ward bed. */
export async function convertToIpd(ctx: ApiContext, id: string, input: z.infer<typeof convertSchema>) {
  const adm = await withTransaction(async (session) => {
    const doc = await loadAdmission(ctx, id, session);
    assertOpen(doc);
    if (doc.admissionNumber) throw new ApiError(400, 'Already admitted (IPD).');
    const current = doc.stays.at(-1);
    const { bed, ward } = await occupyBed(ctx, input.bedId, doc._id, false, session);
    const now = new Date();
    if (current) current.to = now;
    doc.stays.push({ bedId: bed._id, wardId: ward._id, wardName: ward.name, bedName: bed.name, rateType: ward.rateType, rate: ward.rate, from: now } as never);
    doc.admissionNumber = await nextSequence(ctx.businessId, SEQ.admission, { session });
    doc.kind = 'ipd';
    doc.convertedToIpdAt = now;
    if (input.doctorId) doc.doctorId = new mongoose.Types.ObjectId(input.doctorId);
    if (input.departmentId) doc.departmentId = new mongoose.Types.ObjectId(input.departmentId);
    if (input.diagnosis) doc.diagnosis = input.diagnosis;
    await doc.save({ session });
    if (current) await releaseBed(ctx, current.bedId, session);
    return doc;
  });
  await writeAudit(ctx, { action: 'admission.convert', entity: 'Admission', entityId: String(adm._id), entityLabel: `${admissionLabel(adm)} via ${erNo(adm.erNumber)}` });
  return adm;
}

/* ══ Charges, payments, discount, refunds, vitals ══════════ */

export const chargeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('doctor_visit'), doctorId: oid, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), amount: money }),
  z.object({ kind: z.literal('service'), serviceId: oid, discount: money.default(0) }),
  z.object({ kind: z.literal('pharmacy'), amount: money.refine((v) => v > 0, 'must be more than 0'), discount: money.default(0), note: text(120) }),
  z.object({ kind: z.literal('other'), label: z.string().trim().min(2).max(80), amount: money.refine((v) => v > 0, 'must be more than 0') }),
]);

export async function addIpdCharge(ctx: ApiContext, id: string, input: z.infer<typeof chargeSchema>) {
  const result = await withTransaction(async (session) => {
    const adm = await loadAdmission(ctx, id, session);
    assertOpen(adm);
    const payerShare = adm.payer?.type === 'govt_card' ? 'scheme' : 'patient';
    let line: Record<string, unknown>;
    if (input.kind === 'doctor_visit') {
      const doctor = await Doctor.findOne({ _id: input.doctorId, businessId: ctx.businessId }).session(session ?? null).lean();
      if (!doctor) throw new ApiError(404, 'Doctor not found.');
      const date = input.date ?? pkDate();
      const cap = ctx.business.settings?.maxIpdVisitsPerDoctorPerDay ?? 0;
      if (cap > 0) {
        const same = adm.charges.filter((c) => c.kind === 'doctor_visit' && String(c.doctorId) === input.doctorId && c.date === date).length;
        if (same >= cap) throw new ApiError(400, `Only ${cap} visit(s) per doctor per day can be billed.`);
      }
      line = { kind: 'doctor_visit', label: `Visit: ${doctor.name}`, doctorId: doctor._id, date, price: rs(input.amount), discount: 0 };
    } else if (input.kind === 'service') {
      const svc = await Service.findOne({ _id: input.serviceId, businessId: ctx.businessId, isActive: true }).session(session ?? null).lean();
      if (!svc) throw new ApiError(404, 'Test/service not found.');
      const discount = payerShare === 'scheme' ? 0 : rs(input.discount);
      checkDiscount(ctx, svc.price, discount, svc.name);
      line = {
        kind: 'service',
        label: svc.name,
        serviceId: svc._id,
        doctorId: svc.earningDoctorId,
        price: adm.payer?.type === 'panel' ? panelPrice(svc.price, String(svc._id), await loadPanel(ctx, String(adm.payer.payerId), 'ipd', session)) : rs(svc.price),
        discount,
        status: svc.category === 'lab' || svc.category === 'radiology' ? 'pending' : undefined,
      };
    } else if (input.kind === 'pharmacy') {
      const discount = payerShare === 'scheme' ? 0 : rs(input.discount);
      checkDiscount(ctx, rs(input.amount), discount, 'Medicines');
      line = { kind: 'pharmacy', label: input.note ? `Medicines: ${input.note}` : 'Medicines', price: rs(input.amount), discount };
    } else {
      line = { kind: 'other', label: input.label, price: rs(input.amount), discount: 0 };
    }
    // Phase 5: lines the admission's package covers are not billed on their own.
    if (adm.package?.packageId && isCovered(adm.package, line as { kind: string; serviceId?: unknown })) line.packageId = adm.package.packageId;
    adm.charges.push({ ...line, payerShare, refunds: [], addedBy: ctx.user.id, addedByName: ctx.user.name, addedAt: new Date() } as never);
    await adm.save({ session });
    await createOrdersForAdmission(ctx, adm, admissionLabel(adm), session);
    return { adm, line };
  });
  await writeAudit(ctx, { action: 'admission.add_charge', entity: 'Admission', entityId: String(result.adm._id), entityLabel: admissionLabel(result.adm), newValue: { label: result.line.label, price: result.line.price } });
  return result.adm;
}

export const paymentSchema = z.object({
  kind: z.enum(['deposit', 'returned']),
  amount: money.refine((v) => v >= 1, 'must be at least 1'),
  method: z.enum(['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque']),
  note: text(200),
});

/** Deposit (extra advance) or money handed back to the patient. */
export async function ipdPayment(ctx: ApiContext, id: string, input: z.infer<typeof paymentSchema>) {
  if (input.kind === 'returned') {
    ctx.require('canRefund');
    checkRefundLimit(ctx, rs(input.amount));
    if (!input.note) throw new ApiError(400, 'Write why money is returned.');
  }
  const result = await withTransaction(async (session) => {
    const adm = await loadAdmission(ctx, id, session);
    if (input.kind === 'deposit') assertOpen(adm);
    const paid = billOf(ctx, adm).paid;
    if (input.kind === 'returned' && rs(input.amount) > paid) throw new ApiError(400, `Only Rs. ${paid} has been paid.`);
    const receipt = await takePayment(ctx, adm, input.kind, input.amount, input.method, session, input.note);
    await adm.save({ session });
    return { adm, receipt };
  });
  await writeAudit(ctx, {
    action: `admission.${input.kind}`,
    entity: 'Admission',
    entityId: String(result.adm._id),
    entityLabel: admissionLabel(result.adm),
    newValue: { amount: input.amount, method: input.method, receipt: result.receipt },
    reason: input.note,
  });
  return result.adm;
}

export const discountSchema = z.object({ amount: money, reason: z.string().trim().min(3, 'write a reason').max(200) });

/** Rs off the whole bill (handover 6.7). Audit logged. */
export async function setDiscount(ctx: ApiContext, id: string, input: z.infer<typeof discountSchema>) {
  const adm = await loadAdmission(ctx, id);
  assertOpen(adm);
  if (adm.payer?.type === 'govt_card') throw new ApiError(400, 'Govt card bills have no discount.');
  const gross = billOf(ctx, adm).gross;
  checkDiscount(ctx, gross, rs(input.amount), 'Bill');
  const before = adm.discount?.amount ?? 0;
  adm.discount = { amount: rs(input.amount), reason: input.reason };
  await adm.save();
  await writeAudit(ctx, { action: 'admission.discount', entity: 'Admission', entityId: String(adm._id), entityLabel: admissionLabel(adm), oldValue: before, newValue: adm.discount.amount, reason: input.reason });
  return adm;
}

export const lineRefundSchema = z.object({ lineId: oid, amount: money.refine((v) => v >= 1), reason: z.string().trim().min(3, 'write a reason').max(200) });

/** Takes money off one charge line (bill goes down). Cash goes back only via "Money returned". */
export async function refundIpdLine(ctx: ApiContext, id: string, input: z.infer<typeof lineRefundSchema>) {
  ctx.require('canRefund');
  const result = await withTransaction(async (session) => {
    const adm = await loadAdmission(ctx, id, session);
    const line = adm.charges.find((c) => String(c._id) === input.lineId);
    if (!line) throw new ApiError(404, 'Charge line not found.');
    const left = Math.max(0, rs(line.price) - rs(line.discount) - line.refunds.reduce((s, r) => s + r.amount, 0));
    if (rs(input.amount) > left) throw new ApiError(400, `Only Rs. ${left} can be refunded on this line.`);
    line.refunds.push({ amount: rs(input.amount), reason: input.reason, at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
    await adm.save({ session });
    await syncAdmissionEarnings(ctx, earningView(adm), session);
    if (rs(input.amount) === left) await cancelOrders(ctx, adm._id, [line._id], session);
    return { adm, line };
  });
  await writeAudit(ctx, { action: 'admission.refund_line', entity: 'Admission', entityId: String(result.adm._id), entityLabel: `${admissionLabel(result.adm)} · ${result.line.label}`, newValue: input.amount, reason: input.reason });
  return result.adm;
}

export const vitalsSchema = z.object({
  bp: text(20),
  pulse: z.coerce.number().min(0).max(300).optional(),
  temp: z.coerce.number().min(80).max(115).optional(),
  spo2: z.coerce.number().min(0).max(100).optional(),
  resp: z.coerce.number().min(0).max(100).optional(),
  sugar: z.coerce.number().min(0).max(1000).optional(),
  note: text(300),
});

export async function addVitals(ctx: ApiContext, id: string, input: z.infer<typeof vitalsSchema>) {
  const adm = await loadAdmission(ctx, id);
  assertOpen(adm);
  adm.vitals.push({ ...input, at: new Date(), by: ctx.user.id, byName: ctx.user.name } as never);
  await adm.save();
  return adm;
}

export const infoSchema = z.object({ doctorId: oid.optional(), diagnosis: text(300), complaint: text(500), triage: z.enum(TRIAGE).optional() });

export async function updateInfo(ctx: ApiContext, id: string, input: z.infer<typeof infoSchema>) {
  const adm = await loadAdmission(ctx, id);
  assertOpen(adm);
  if (input.doctorId) adm.doctorId = new mongoose.Types.ObjectId(input.doctorId);
  if (input.diagnosis !== undefined) adm.diagnosis = input.diagnosis;
  if (input.complaint !== undefined) adm.complaint = input.complaint;
  if (input.triage) adm.triage = input.triage;
  await adm.save();
  return adm;
}

/* ══ OT (procedure engine F4) ══════════════════════════════ */

/* ══ Discharge ═════════════════════════════════════════════ */

/** Things that block discharge (handover 6.7, rule 5). */
export async function dischargeBlockers(ctx: ApiContext, adm: AdmissionDoc, extraPayment = 0) {
  const blockers: string[] = [];
  const [openOt, openTests, openIndents, wardSales] = await Promise.all([
    Procedure.countDocuments({ businessId: ctx.businessId, admissionId: adm._id, status: 'booked' }),
    DiagnosticOrder.countDocuments({ businessId: ctx.businessId, 'source.id': adm._id, status: { $in: ['pending', 'processing'] } }),
    Indent.countDocuments({ businessId: ctx.businessId, admissionId: adm._id, status: 'requested' }),
    Sale.exists({ businessId: ctx.businessId, admissionId: adm._id, type: 'sale' }),
  ]);
  if (openOt) blockers.push(`${openOt} OT booking(s) still booked`);
  if (openTests) blockers.push(`${openTests} test(s) still pending or processing`);
  // Phase 7: open ward requests; unused ward medicines must be checked for return.
  if (openIndents) blockers.push(`${openIndents} indent(s) still open`);
  if (wardSales && !adm.wardMedsCheck?.at) blockers.push('Unused ward medicines not checked for return');
  const bill = billOf(ctx, adm);
  const balance = bill.balance - rs(extraPayment);
  if (balance < 0) blockers.push(`Refund due to patient: Rs. ${-balance}`);
  if (balance > 0 && ctx.business.settings?.requireFullPaymentAtDischarge !== false) blockers.push(`Bill not fully paid: Rs. ${balance} due`);
  return { blockers, bill, balance };
}

export const dischargeSchema = z.object({
  type: z.enum(DISCHARGE_TYPES),
  condition: z.enum(DISCHARGE_CONDITIONS),
  referredTo: text(120),
  summary: z
    .object({ diagnosis: text(500), procedures: text(1000), treatment: text(2000), advice: text(1000), followUp: text(200) })
    .default({ diagnosis: undefined, procedures: undefined, treatment: undefined, advice: undefined, followUp: undefined }),
  finalPayment: z.object({ amount: money, method: z.enum(['cash', 'easypaisa', 'jazzcash', 'bank', 'cheque']) }).optional(),
  /** Put whatever is still unpaid on the patient's khata (allowed when the setting is off, or by override). */
  balanceToKhata: z.boolean().default(false),
  /** Owner only: discharge despite blockers, with a reason. */
  overrideReason: text(300),
});

export async function discharge(ctx: ApiContext, id: string, input: z.infer<typeof dischargeSchema>) {
  if (input.type === 'referred' && !input.referredTo) throw new ApiError(400, 'Write the hospital the patient is referred to.');
  const pre = await loadAdmission(ctx, id);
  assertOpen(pre);
  const pay = input.finalPayment && pre.payer?.type !== 'govt_card' ? rs(input.finalPayment.amount) : 0;
  const check = await dischargeBlockers(ctx, pre, pay);
  // Unpaid going to khata clears the "not fully paid" blocker only when the setting allows it.
  let blockers = check.blockers;
  const fullPayRule = ctx.business.settings?.requireFullPaymentAtDischarge !== false;
  if (input.balanceToKhata && !fullPayRule) blockers = blockers.filter((b) => !b.startsWith('Bill not fully paid'));
  if (blockers.length > 0) {
    if (!input.overrideReason) throw Object.assign(new ApiError(409, `Cannot discharge: ${blockers.join('; ')}.`), { blockers });
    if (ctx.user.role !== 'owner') throw new ApiError(403, `Only the owner can discharge with: ${blockers.join('; ')}.`);
  }

  const adm = await withTransaction(async (session) => {
    const doc = await loadAdmission(ctx, id, session);
    assertOpen(doc);
    if (pay > 0) await takePayment(ctx, doc, 'final', pay, input.finalPayment!.method, session);
    const now = new Date();
    const current = doc.stays.at(-1);
    if (current && !current.to) current.to = now;
    doc.status = 'discharged';
    const info: NonNullable<AdmissionDoc['discharge']> = {
      at: now,
      type: input.type,
      condition: input.condition,
      referredTo: input.referredTo,
      summary: input.summary,
      byName: ctx.user.name,
    };
    doc.discharge = info;
    // Whatever is still unpaid → khata (rule 6).
    const bill = billOf(ctx, doc, now);
    let creditAmount = 0;
    if (bill.balance > 0 && (input.balanceToKhata || input.overrideReason)) {
      creditAmount = bill.balance;
      await takePayment(ctx, doc, 'final', creditAmount, 'credit', session, 'Unpaid at discharge → khata');
    }
    const finalBill = billOf(ctx, doc, now);
    info.creditAmount = creditAmount || undefined;
    info.bill = finalBill;
    if (blockers.length > 0) info.override = { by: ctx.user.id, byName: ctx.user.name, reason: input.overrideReason, blockers };
    if (ctx.business.settings?.gatePass) info.gatePassNumber = await nextSequence(ctx.businessId, SEQ.gatePass, { session });
    doc.discharge = info;
    doc.markModified('discharge');
    await doc.save({ session });
    await syncAdmissionEarnings(ctx, earningView(doc), session);
    await syncClaim(
      ctx,
      {
        type: 'admission',
        id: doc._id,
        label: admissionLabel(doc),
        patientId: doc.patientId,
        patientName: doc.patientSnapshot.name,
        mrNumber: doc.patientSnapshot.mrNumber,
        memberNo: doc.payer?.memberNo ?? doc.payer?.cnic,
        serviceDate: now,
        payer: { type: doc.payer?.type ?? 'cash', scheme: doc.payer?.scheme, payerId: doc.payer?.payerId },
        amount: finalBill.schemeDue,
      },
      session,
    );
    if (current) await releaseBed(ctx, current.bedId, session);
    return doc;
  });
  await writeAudit(ctx, {
    action: blockers.length ? 'admission.discharge_override' : 'admission.discharge',
    entity: 'Admission',
    entityId: String(adm._id),
    entityLabel: `${admissionLabel(adm)} · ${adm.patientSnapshot.name}`,
    newValue: { type: input.type, balanceToKhata: adm.discharge?.creditAmount, blockers },
    reason: input.overrideReason,
  });
  return adm;
}

/* ══ Lists and detail ══════════════════════════════════════ */

export async function listAdmissions(ctx: ApiContext, q: { status?: string | null; kind?: string | null; search?: string | null }) {
  const filter: Record<string, unknown> = { businessId: ctx.businessId, branchId: ctx.branchId };
  if (q.status === 'admitted' || q.status === 'discharged') filter.status = q.status;
  if (q.kind === 'er') filter.kind = 'er';
  if (q.kind === 'ipd') filter.kind = 'ipd';
  const s = (q.search ?? '').trim();
  if (s) {
    const num = Number(s.replace(/\D/g, ''));
    const rx = { $regex: s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = [
      { 'patientSnapshot.name': rx },
      ...(num ? [{ admissionNumber: num }, { erNumber: num }, { 'patientSnapshot.mrNumber': num }] : []),
    ];
  }
  const rows = await Admission.find(filter).sort({ status: 1, admittedAt: -1 }).limit(200).lean();
  const doctors = new Map((await Doctor.find({ _id: { $in: rows.map((r) => r.doctorId).filter(isId) } }).select('name').lean()).map((d) => [String(d._id), d.name]));
  return rows.map((a) => {
    const bill = billOf(ctx, a);
    const stay = a.stays.at(-1);
    return {
      _id: String(a._id),
      kind: a.kind,
      number: admissionLabel(a),
      erNumber: a.erNumber ? erNo(a.erNumber) : null,
      status: a.status,
      triage: a.triage ?? null,
      patient: a.patientSnapshot,
      doctor: a.doctorId ? (doctors.get(String(a.doctorId)) ?? null) : null,
      bed: stay ? `${stay.wardName} · ${stay.bedName}` : null,
      admittedAt: a.admittedAt,
      dischargedAt: a.discharge?.at ?? null,
      payer: a.payer?.type ?? 'cash',
      complaint: a.complaint ?? null,
      net: bill.net,
      paid: bill.paid,
      balance: bill.balance,
    };
  });
}

export async function admissionDetail(ctx: ApiContext, id: string) {
  const adm = await loadAdmission(ctx, id);
  const plain = adm.toObject() as AdmissionDoc;
  const docIds = [plain.doctorId, ...plain.charges.map((c) => c.doctorId)].filter(isId);
  const [doctors, orders, procedures, patient, checks] = await Promise.all([
    Doctor.find({ _id: { $in: docIds } }).select('name qualification pmdcNumber').lean(),
    DiagnosticOrder.find({ businessId: ctx.businessId, 'source.id': adm._id }).sort({ createdAt: -1 }).lean(),
    Procedure.find({ businessId: ctx.businessId, admissionId: adm._id }).sort({ scheduledAt: -1 }).lean(),
    Patient.findById(plain.patientId).lean(),
    plain.status === 'admitted' ? dischargeBlockers(ctx, plain) : Promise.resolve(null),
  ]);
  return {
    admission: plain,
    number: admissionLabel(plain),
    erNumber: plain.erNumber ? erNo(plain.erNumber) : null,
    bill: plain.status === 'discharged' && plain.discharge?.bill ? plain.discharge.bill : billOf(ctx, plain),
    doctors: doctors.map((d) => ({ _id: String(d._id), name: d.name, qualification: d.qualification, pmdcNumber: d.pmdcNumber })),
    orders,
    procedures,
    patient,
    blockers: checks?.blockers ?? [],
    settings: {
      requireFullPaymentAtDischarge: ctx.business.settings?.requireFullPaymentAtDischarge !== false,
      gatePass: Boolean(ctx.business.settings?.gatePass),
      roomChargeRule: ctx.business.settings?.roomChargeRule ?? 'per24h',
    },
  };
}

export { BED_STATUSES };

/* ══ Packages (phase 5) ═════════════════════════════════════ */

export const attachPackageSchema = z.object({ packageId: z.string().nullable() });

/**
 * Put the admission on a fixed-price package (or take it off). Lines the
 * package covers (now and later) stop being billed on their own; the package
 * price and its ward days replace them. Only before discharge.
 */
export async function attachPackage(ctx: ApiContext, id: string, input: z.infer<typeof attachPackageSchema>) {
  const adm = await loadAdmission(ctx, id);
  assertOpen(adm);
  if (input.packageId) {
    if (!mongoose.isValidObjectId(input.packageId)) throw new ApiError(400, 'Invalid package.');
    const pkg = await CarePackage.findOne({ _id: input.packageId, businessId: ctx.businessId, isActive: true }).lean();
    if (!pkg) throw new ApiError(404, 'Package not found.');
    adm.package = { packageId: pkg._id, name: pkg.name, price: pkg.price, roomDays: pkg.roomDays, covers: pkg.covers };
    for (const c of adm.charges) {
      const covered = isCovered(pkg, c as { kind: string; serviceId?: unknown });
      (c as unknown as { packageId?: unknown }).packageId = covered ? pkg._id : undefined;
    }
  } else {
    adm.package = undefined;
    for (const c of adm.charges) (c as unknown as { packageId?: unknown }).packageId = undefined;
  }
  adm.markModified('package');
  adm.markModified('charges');
  await adm.save();
  await writeAudit(ctx, { action: input.packageId ? 'admission.package' : 'admission.package_removed', entity: 'Admission', entityId: String(adm._id), entityLabel: admissionLabel(adm), newValue: adm.package?.name ?? null });
  return adm;
}
