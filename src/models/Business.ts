import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { defineModel } from './_model';
import { BUSINESS_TYPES, MODULES } from '@/lib/access';

/** Tenant. `type` is fixed at creation (handover 6.19). Settings follow handover 6.17. */
const settingsSchema = new Schema(
  {
    // Modules in use
    disabledModules: { type: [String], enum: MODULES, default: [] },
    simplifiedBilling: { type: Boolean, default: true },
    manualPrescription: { type: Boolean, default: true },

    // Profile / prints
    receiptHeader: String,
    receiptFooter: String,
    prescriptionHeader: String,
    printerWidth: { type: String, enum: ['58mm', '80mm'], default: '80mm' },
    /** Colours on A4 prints (lab report, discharge, bills): headings, bands, table heads. */
    printPrimaryColor: { type: String, default: '#1d7480' },
    printSecondaryColor: { type: String, default: '#12364a' },
    /** Optional app theme colours (buttons, menu, links). Empty = CareFlow default green/blue. */
    appPrimaryColor: { type: String, default: '' },
    appSecondaryColor: { type: String, default: '' },
    whatsappNumber: String,
    showCashierOnReceipt: { type: Boolean, default: true },
    showCustomerOnReceipt: { type: Boolean, default: true },
    enableTestSlip: { type: Boolean, default: false },
    enableMedicineReceipt: { type: Boolean, default: false },
    consentText: String,

    // Patients & OPD
    requirePatientPhone: { type: Boolean, default: true },
    mrNumberStart: { type: Number, default: 1 },
    treatmentNumberStart: { type: Number, default: 1 },
    tokenNumbering: { type: String, enum: ['hospital', 'department', 'doctor'], default: 'doctor' },

    // Govt card (Sehat Card)
    govtCardOpd: { type: Boolean, default: false },
    govtCardIpd: { type: Boolean, default: false },
    govtCardSchemeName: { type: String, default: 'Sehat Card' },

    // Hospital
    roomChargeRule: { type: String, enum: ['per24h', 'calendar'], default: 'per24h' },
    erFee: { type: Number, default: 0 },
    bedAfterDischarge: { type: String, enum: ['available', 'cleaning'], default: 'available' },
    gatePass: { type: Boolean, default: false },
    requireFullPaymentAtDischarge: { type: Boolean, default: true },
    requireCashShift: { type: Boolean, default: false },

    // Commission (handover 6.11 defaults)
    commissionDiscountMode: { type: String, enum: ['hospital_first', 'proportional'], default: 'hospital_first' },
    commissionPayableOn: { type: String, enum: ['billing', 'realisation'], default: 'billing' },
    maxIpdVisitsPerDoctorPerDay: { type: Number, default: 0 }, // 0 = no cap
    payoutCycle: { type: String, enum: ['monthly', 'weekly', 'on_demand'], default: 'monthly' },

    // Billing
    paymentMethods: { type: [String], default: ['cash', 'easypaisa', 'jazzcash', 'credit'] },
    easypaisaAccount: String,
    jazzcashAccount: String,
    discountMode: { type: String, enum: ['percent', 'amount'], default: 'amount' },
    taxRate: { type: Number, default: 0 },

    // Notifications / stock
    lowStockThreshold: { type: Number, default: 10 },
    expiryAlertDays: { type: Number, default: 60 },
    /** Phase 9: names printed in the lab report footer (pathologist, radiologist…). */
    labSignatories: { type: [{ name: String, title: String, _id: false }], default: [] },
    /** Phase 8: a reused dialyzer must be changed after this many uses. */
    dialyzerMaxReuse: { type: Number, default: 6 },
    /** Phase 11: biometric attendance. */
    lateGraceMinutes: { type: Number, default: 15 },
    /** Every N late days = 1 unpaid day (0 = off). */
    latesPerDayCut: { type: Number, default: 0 },
  },
  { _id: false },
);

const subscriptionSchema = new Schema(
  {
    plan: { type: String, enum: ['trial', 'premium'], default: 'trial' },
    billingDuration: { type: String, enum: ['monthly', 'six_months', 'annual'], default: 'monthly' },
    billingAmount: { type: Number, default: 0 },
    standardAmount: { type: Number, default: 0 },
    monthlyDiscount: { type: Number, default: 0 },
    /** Whole-period price agreed with the client; wins over plan + add-ons (rule 13). */
    customAmount: { type: Number, default: 0 },
    addOns: { type: [{ label: String, monthly: Number, _id: false }], default: [] },
    startDate: Date,
    endDate: Date,
    outstandingBalance: { type: Number, default: 0 },
    /** Invoice number sent but not paid yet (two-step invoices). */
    pendingInvoice: String,
    /** One-time setup contract. */
    setupPrice: { type: Number, default: 0 },
    setupAdvance: { type: Number, default: 0 },
  },
  { _id: false },
);

const businessSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    type: { type: String, enum: BUSINESS_TYPES, required: true, immutable: true },
    logo: String,
    address: String,
    phone: String,
    settings: { type: settingsSchema, default: () => ({}) },
    subscription: { type: subscriptionSchema, default: () => ({}) },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type BusinessDoc = InferSchemaType<typeof businessSchema> & { _id: mongoose.Types.ObjectId };
export const Business: Model<BusinessDoc> = defineModel<BusinessDoc>('Business', businessSchema);
