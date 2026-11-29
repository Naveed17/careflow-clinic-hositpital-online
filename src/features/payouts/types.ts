import type { CommissionCategory } from '@/lib/commission';

export interface EarningView {
  _id: string;
  doctorId: string;
  doctorName?: string;
  category: CommissionCategory;
  sourceType: 'token' | 'admission';
  sourceLabel?: string;
  patientName?: string;
  lineLabel?: string;
  linePrice?: number;
  ruleType?: 'percent' | 'fixed';
  ruleValue?: number;
  amount: number;
  status: 'pending' | 'payable' | 'paid';
  payoutId?: string;
  date: string;
  note?: string;
  createdAt: string;
}

export interface PayoutView {
  _id: string;
  voucher: string;
  doctorName?: string;
  amount: number;
  method: string;
  reference?: string;
  note?: string;
  lineCount?: number;
  byName?: string;
  createdAt: string;
}

export interface DoctorPayoutRow {
  _id: string;
  name: string;
  specialization?: string;
  isOwner: boolean;
  payable: number;
  pending: number;
  paid: number;
}
