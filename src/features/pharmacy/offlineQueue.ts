'use client';

/**
 * Offline POS (handover 6.5): when the internet drops, a sale is kept in this
 * browser with a client sale id and sent when the connection is back. The
 * server ignores a second copy with the same id, so nothing is sold twice.
 * Ward-pharmacy sales are never queued (they need the live IPD bill).
 */
const KEY = 'carefellow-pos-queue';
const CATALOG_KEY = 'carefellow-pos-catalog';

export interface QueuedSale {
  clientSaleId: string;
  body: Record<string, unknown>;
  queuedAt: string;
  lastError?: string;
}

export function newClientSaleId(): string {
  return `OFF-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function readQueue(): QueuedSale[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as QueuedSale[];
  } catch {
    return [];
  }
}

function writeQueue(q: QueuedSale[]) {
  localStorage.setItem(KEY, JSON.stringify(q));
  window.dispatchEvent(new Event('carefellow-pos-queue'));
}

export function enqueue(sale: QueuedSale) {
  writeQueue([...readQueue(), sale]);
}

/** Try to send every queued sale. Returns how many went through. */
export async function flushQueue(): Promise<number> {
  const q = readQueue();
  if (q.length === 0) return 0;
  let sent = 0;
  const left: QueuedSale[] = [];
  for (const item of q) {
    try {
      const res = await fetch('/api/pharmacy/sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item.body) });
      if (res.ok) {
        sent += 1;
        continue;
      }
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      // A real refusal (e.g. stock ran out) stays in the queue with the reason, for staff to see.
      left.push({ ...item, lastError: data?.error ?? `Error ${res.status}` });
    } catch {
      left.push(item); // still offline
    }
  }
  writeQueue(left);
  return sent;
}

export function discardQueued(id: string) {
  writeQueue(readQueue().filter((x) => x.clientSaleId !== id));
}

/** Last product list, so search still works offline. */
export function cacheCatalog(products: unknown[]) {
  try {
    localStorage.setItem(CATALOG_KEY, JSON.stringify(products));
  } catch {
    /* storage full: skip */
  }
}
export function cachedCatalog<T>(): T[] {
  try {
    return JSON.parse(localStorage.getItem(CATALOG_KEY) ?? '[]') as T[];
  } catch {
    return [];
  }
}
