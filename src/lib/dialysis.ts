/** Dialysis govt cheque maths, shared by server and client. */

export type TaxType = 'percent' | 'fixed';

export interface ChequeSplit {
  gross: number;
  tax: number;
  net: number;
  totalSessions: number;
  perSessionGross: number;
  perSessionNet: number;
  rows: { id: string; sessions: number; gross: number; tax: number; net: number }[];
}

/** Splits `total` (whole units) by weights with largest remainder, so the parts add up exactly. */
function split(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let left = total - parts.reduce((s, p) => s + p, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) parts[order[k].i]++;
  return parts;
}

/**
 * A govt cheque for many patients: gross total, minus tax (percent of gross or a
 * fixed amount), and the rest shared by each patient's session count.
 * Worked in paisa so every column adds up to the cheque exactly.
 */
export function splitCheque(rows: { id: string; sessions: number }[], gross: number, taxType: TaxType, taxValue: number): ChequeSplit {
  const G = Math.round(gross * 100);
  const T = Math.min(G, Math.max(0, Math.round(taxType === 'percent' ? (G * taxValue) / 100 : taxValue * 100)));
  const N = G - T;
  const weights = rows.map((r) => Math.max(0, r.sessions));
  const totalSessions = weights.reduce((s, w) => s + w, 0);
  const g = split(G, weights);
  const n = split(N, weights);
  return {
    gross: G / 100,
    tax: T / 100,
    net: N / 100,
    totalSessions,
    perSessionGross: totalSessions ? G / 100 / totalSessions : 0,
    perSessionNet: totalSessions ? N / 100 / totalSessions : 0,
    rows: rows.map((r, i) => ({ id: r.id, sessions: weights[i], gross: g[i] / 100, tax: (g[i] - n[i]) / 100, net: n[i] / 100 })),
  };
}
