export interface ProductView {
  _id: string;
  name: string;
  urduName?: string;
  genericName?: string;
  company?: string;
  category?: string;
  form: string;
  barcode?: string;
  unit: string;
  packName: string;
  unitsPerPack: number;
  salePrice: number;
  packSalePrice: number | null;
  purchasePrice: number | null;
  lowStockThreshold: number;
  rackLocation?: string;
  prescriptionRequired: boolean;
  isActive: boolean;
  stock: number;
  expiredStock: number;
  nextExpiry: string | null;
  low: boolean;
  expiringSoon: boolean;
  batches: { _id: string; batchNumber: string; expiry: string; quantity: number; purchasePrice: number | null; expired: boolean }[];
}

export interface SupplierView {
  _id: string;
  name: string;
  company?: string;
  phone?: string;
  address?: string;
  notes?: string;
  email?: string;
  contactPerson?: string;
  creditDays?: number;
  balance: number;
  /** Part of the balance older than the credit days. */
  overdue?: number;
  isActive: boolean;
}

export interface SaleItemView {
  _id: string;
  productId: string;
  name: string;
  sellUnit: 'unit' | 'pack';
  unitLabel?: string;
  displayQty: number;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  lineTotal: number;
  returnedQty: number;
  batches: { batchNumber?: string; expiry?: string; quantity: number }[];
}

export interface SaleView {
  _id: string;
  type: 'sale' | 'return';
  invoiceNumber: string;
  originalSaleId?: string;
  items: SaleItemView[];
  subtotal: number;
  lineDiscount: number;
  billDiscount: number;
  grandTotal: number;
  payments: { method: string; amount: number }[];
  customerName?: string;
  customerPhone?: string;
  admissionLabel?: string;
  cashierName?: string;
  returnedAmount: number;
  reason?: string;
  createdAt: string;
}

export interface PurchaseView {
  _id: string;
  purchaseNumber: number;
  supplierName?: string;
  supplierInvoice?: string;
  date: string;
  lines: { name: string; batchNumber: string; expiry: string; packs: number; loose: number; bonus: number; quantity: number; lineTotal: number }[];
  subtotal?: number;
  discount?: number;
  tax?: number;
  freight?: number;
  total: number;
  paid: number;
  owed: number;
  createdByName?: string;
}

export interface CartLine {
  product: ProductView;
  sellUnit: 'unit' | 'pack';
  qty: number;
  discountPct: number;
}

export const purchaseNo = (n: number) => `P-${String(n).padStart(4, '0')}`;
