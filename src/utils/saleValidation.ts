import type { PaymentMethod, Sale, SaleItem, SaleStatus } from '../types';

const VALID_PAYMENT_METHODS = new Set<PaymentMethod>(['Cash', 'UPI', 'Card', 'Other']);
const VALID_SALE_STATUSES = new Set<SaleStatus>(['Paid', 'Pending', 'Cancelled']);

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Runtime validation for authoritative sale records returned by the server / Supabase RPC.
 * Prevents tampered or malformed upstream payloads from corrupting client/server state.
 */
export function validateAuthoritativeSale(
  raw: unknown
): { valid: true; sale: Sale } | { valid: false; error: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { valid: false, error: 'Sale response must be an object.' };
  }

  const obj = raw as Record<string, unknown>;
  const id = Number(obj.id);
  if (!Number.isInteger(id) || id <= 0) {
    return { valid: false, error: 'Sale response is missing a valid numeric id.' };
  }

  const invoiceNumber =
    typeof obj.invoice_number === 'string' ? obj.invoice_number.trim() : '';
  if (!invoiceNumber) {
    return { valid: false, error: 'Sale response is missing an invoice_number.' };
  }

  const customerName =
    typeof obj.customer_name === 'string' && obj.customer_name.trim()
      ? obj.customer_name.trim()
      : 'Walk-in Customer';

  const saleDateRaw = typeof obj.sale_date === 'string' ? obj.sale_date.trim() : '';
  if (!saleDateRaw || Number.isNaN(new Date(saleDateRaw).getTime())) {
    return { valid: false, error: 'Sale response has an invalid sale_date.' };
  }

  const paymentMethod = String(obj.payment_method || '').trim() as PaymentMethod;
  if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
    return { valid: false, error: 'Sale response has an invalid payment_method.' };
  }

  const status = String(obj.status || 'Paid').trim() as SaleStatus;
  if (!VALID_SALE_STATUSES.has(status)) {
    return { valid: false, error: 'Sale response has an invalid status.' };
  }

  const subtotal = Number(obj.subtotal);
  const discount = obj.discount === undefined || obj.discount === null ? 0 : Number(obj.discount);
  const tax = Number(obj.tax);
  const totalAmount = Number(obj.total_amount);

  if (
    !Number.isFinite(subtotal) ||
    subtotal < 0 ||
    !Number.isFinite(discount) ||
    discount < 0 ||
    !Number.isFinite(tax) ||
    tax < 0 ||
    !Number.isFinite(totalAmount) ||
    totalAmount < 0
  ) {
    return { valid: false, error: 'Sale response contains invalid negative or non-numeric totals.' };
  }

  if (discount > subtotal + 0.02) {
    return { valid: false, error: 'Sale response discount exceeds subtotal.' };
  }

  const expectedTotal = roundCurrency(Math.max(0, subtotal - discount) + tax);
  if (Math.abs(totalAmount - expectedTotal) > 0.05) {
    return {
      valid: false,
      error: `Sale response total_amount (${totalAmount}) does not match expected total (${expectedTotal}).`,
    };
  }

  if (!Array.isArray(obj.items) || obj.items.length === 0) {
    return { valid: false, error: 'Sale response must contain at least one line item.' };
  }

  const validatedItems: SaleItem[] = [];
  for (let i = 0; i < obj.items.length; i++) {
    const rawLine = obj.items[i];
    if (typeof rawLine !== 'object' || rawLine === null) {
      return { valid: false, error: `Sale line item ${i + 1} is malformed.` };
    }
    const line = rawLine as Record<string, unknown>;
    const productId = Number(line.product_id);
    const productName =
      typeof line.product_name === 'string' && line.product_name.trim()
        ? line.product_name.trim()
        : '';
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unit_price);
    const totalPrice = Number(line.total_price);

    if (!Number.isInteger(productId) || productId <= 0) {
      return { valid: false, error: `Sale line item ${i + 1} has invalid product_id.` };
    }
    if (!productName) {
      return { valid: false, error: `Sale line item ${i + 1} is missing product_name.` };
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return { valid: false, error: `Sale line item ${i + 1} has invalid quantity.` };
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(totalPrice) || totalPrice < 0) {
      return { valid: false, error: `Sale line item ${i + 1} has invalid pricing.` };
    }

    validatedItems.push({
      id: Number.isInteger(Number(line.id)) && Number(line.id) > 0 ? Number(line.id) : i + 1,
      sale_id: Number.isInteger(Number(line.sale_id)) && Number(line.sale_id) > 0 ? Number(line.sale_id) : id,
      product_id: productId,
      product_name: productName,
      quantity,
      unit_price: roundCurrency(unitPrice),
      total_price: roundCurrency(totalPrice),
    });
  }

  let taxPercentageApplied: number | undefined;
  if (obj.tax_percentage_applied !== undefined && obj.tax_percentage_applied !== null) {
    const parsedTaxPct = Number(obj.tax_percentage_applied);
    if (!Number.isFinite(parsedTaxPct) || parsedTaxPct < 0 || parsedTaxPct > 30) {
      return { valid: false, error: 'Sale response has an invalid tax_percentage_applied.' };
    }
    taxPercentageApplied = parsedTaxPct;
  }

  let customerId: number | null = null;
  if (obj.customer_id !== undefined && obj.customer_id !== null && obj.customer_id !== '') {
    const parsedCustId = Number(obj.customer_id);
    if (!Number.isInteger(parsedCustId) || parsedCustId <= 0) {
      return { valid: false, error: 'Sale response has an invalid customer_id.' };
    }
    customerId = parsedCustId;
  }

  const sale: Sale = {
    id,
    invoice_number: invoiceNumber,
    client_request_id:
      typeof obj.client_request_id === 'string' && obj.client_request_id.trim()
        ? obj.client_request_id.trim()
        : undefined,
    customer_id: customerId,
    customer_name: customerName,
    customer_phone:
      typeof obj.customer_phone === 'string' && obj.customer_phone.trim()
        ? obj.customer_phone.trim()
        : undefined,
    customer_email:
      typeof obj.customer_email === 'string' && obj.customer_email.trim()
        ? obj.customer_email.trim()
        : undefined,
    user_id:
      obj.user_id !== undefined && obj.user_id !== null && Number.isInteger(Number(obj.user_id))
        ? Number(obj.user_id)
        : null,
    auth_user_id: typeof obj.auth_user_id === 'string' ? obj.auth_user_id : null,
    user_name: typeof obj.user_name === 'string' && obj.user_name.trim() ? obj.user_name.trim() : 'Authenticated User',
    sale_date: saleDateRaw,
    subtotal: roundCurrency(subtotal),
    discount: roundCurrency(discount),
    tax: roundCurrency(tax),
    tax_percentage_applied: taxPercentageApplied,
    total_amount: roundCurrency(totalAmount),
    payment_method: paymentMethod,
    status,
    items: validatedItems,
  };

  return { valid: true, sale };
}

/**
 * Permits only safe HTTP/HTTPS product image URLs, rejecting javascript:, data:, vbscript:, etc.
 */
export function sanitizeImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
