export interface ShiftTotalsView {
  cashIn: number;
  cashOut: number;
  byMethod: { method: string; in: number; out: number }[];
  byCategory: { category: string; in: number; out: number }[];
  entries: number;
  expectedCash: number;
}

export interface ShiftView {
  _id: string;
  shiftNumber: number;
  userId: string;
  userName?: string;
  status: 'open' | 'closed';
  openedAt: string;
  openingFloat: number;
  closedAt?: string;
  expectedCash?: number;
  countedCash?: number;
  difference?: number;
  closeNote?: string;
  totals?: Omit<ShiftTotalsView, 'expectedCash'>;
  approval: { status: 'not_needed' | 'pending' | 'approved'; byName?: string; at?: string; note?: string };
  live?: ShiftTotalsView | null;
}

export interface ShiftOverview {
  mine: ShiftView | null;
  live: ShiftTotalsView | null;
  canApprove: boolean;
  shifts: ShiftView[];
}
