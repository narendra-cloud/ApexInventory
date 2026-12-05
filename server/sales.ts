import type { AuthenticatedUser } from './auth.ts';
import {
  resolveSupabaseAuthConfig,
  type ResolvedSupabaseAuthConfig,
} from './config.ts';
import { validateAuthoritativeSale } from '../src/utils/saleValidation.ts';

export type ServerPaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Other';

export interface SaleRequestItemInput {
  product_id: number;
  quantity: number;
}

export interface ValidatedSaleRequest {
  clientRequestId: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  items: SaleRequestItemInput[];
  discount: number;
  payment_method: ServerPaymentMethod;
}

export interface CatalogProductRecord {
  id: number;
  name: string;
  selling_price: number;
  quantity: number;
  reorder_level: number;
  status?: string;
}

export interface AuthoritativeSaleLine {
  product_id: number;
  product_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface AuthoritativeSaleResult {
  id: number;
  invoice_number: string;
  client_request_id: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  user_id: number | null;
  auth_user_id: string;
  user_name: string;
  sale_date: string;
  subtotal: number;
  discount: number;
  tax: number;
  tax_percentage_applied: number;
  total_amount: number;
  payment_method: ServerPaymentMethod;
  status: 'Paid' | 'Pending' | 'Cancelled';
  items: AuthoritativeSaleLine[];
}

export class SaleValidationError extends Error {
  public readonly status: number;
  public readonly code:
    | 'VALIDATION_ERROR'
    | 'TAX_NOT_CONFIGURED'
    | 'INSUFFICIENT_STOCK'
    | 'PRODUCT_NOT_FOUND'
    | 'MIGRATION_REQUIRED'
    | 'UPSTREAM_ERROR';

  constructor(
    status: number,
    code: SaleValidationError['code'],
    message: string
  ) {
    super(message);
    this.name = 'SaleValidationError';
    this.status = status;
    this.code = code;
  }
}

const VALID_PAYMENT_METHODS = new Set<ServerPaymentMethod>([
  'Cash',
  'UPI',
  'Card',
  'Other',
]);

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function validateSaleRequest(raw: unknown): ValidatedSaleRequest {
  if (typeof raw !== 'object' || raw === null) {
    throw new SaleValidationError(400, 'VALIDATION_ERROR', 'Sale payload must be a JSON object.');
  }

  const body = raw as Record<string, unknown>;

  const clientRequestId =
    typeof body.client_request_id === 'string'
      ? body.client_request_id.trim()
      : typeof body.clientRequestId === 'string'
      ? body.clientRequestId.trim()
      : '';

  if (!clientRequestId || clientRequestId.length < 8 || clientRequestId.length > 128) {
    throw new SaleValidationError(
      400,
      'VALIDATION_ERROR',
      'A valid client_request_id idempotency key (8-128 chars) is required.'
    );
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new SaleValidationError(
      400,
      'VALIDATION_ERROR',
      'Sale must include at least one product line item.'
    );
  }

  if (body.items.length > 100) {
    throw new SaleValidationError(
      400,
      'VALIDATION_ERROR',
      'Sale exceeds maximum 100 line items per checkout.'
    );
  }

  // Merge duplicate product_id entries so split lines cannot bypass stock verification
  const mergedQtyByProduct = new Map<number, number>();
  for (const rawItem of body.items) {
    if (typeof rawItem !== 'object' || rawItem === null) {
      throw new SaleValidationError(400, 'VALIDATION_ERROR', 'Each sale item must be an object.');
    }
    const item = rawItem as Record<string, unknown>;
    const productId = Number(item.product_id);
    const quantity = Number(item.quantity);

    if (!Number.isInteger(productId) || productId <= 0) {
      throw new SaleValidationError(400, 'VALIDATION_ERROR', 'Each sale item must reference a valid product ID.');
    }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100_000) {
      throw new SaleValidationError(
        400,
        'VALIDATION_ERROR',
        'Item quantity must be a positive whole number.'
      );
    }

    mergedQtyByProduct.set(productId, (mergedQtyByProduct.get(productId) || 0) + quantity);
  }

  const items: SaleRequestItemInput[] = Array.from(mergedQtyByProduct.entries()).map(
    ([product_id, quantity]) => ({ product_id, quantity })
  );

  const rawDiscount = body.discount === undefined || body.discount === null ? 0 : Number(body.discount);
  if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
    throw new SaleValidationError(
      400,
      'VALIDATION_ERROR',
      'Discount must be a finite number of 0 or greater.'
    );
  }

  const paymentMethod = String(body.payment_method || '').trim() as ServerPaymentMethod;
  if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
    throw new SaleValidationError(
      400,
      'VALIDATION_ERROR',
      'Payment method must be Cash, UPI, Card, or Other.'
    );
  }

  let customer_id: number | null = null;
  if (body.customer_id !== undefined && body.customer_id !== null && body.customer_id !== '') {
    const parsedCustomerId = Number(body.customer_id);
    if (!Number.isInteger(parsedCustomerId) || parsedCustomerId <= 0) {
      throw new SaleValidationError(400, 'VALIDATION_ERROR', 'Customer ID is invalid.');
    }
    customer_id = parsedCustomerId;
  }

  const customer_name =
    typeof body.customer_name === 'string' && body.customer_name.trim()
      ? body.customer_name.trim().slice(0, 140)
      : 'Walk-in Customer';
  const customer_phone =
    typeof body.customer_phone === 'string' && body.customer_phone.trim()
      ? body.customer_phone.trim().slice(0, 40)
      : undefined;
  const customer_email =
    typeof body.customer_email === 'string' && body.customer_email.trim()
      ? body.customer_email.trim().slice(0, 140)
      : undefined;

  return {
    clientRequestId,
    customer_id,
    customer_name,
    customer_phone,
    customer_email,
    items,
    discount: roundCurrency(rawDiscount),
    payment_method: paymentMethod,
  };
}

/**
 * Authoritative server-side sale math: ignores any client-submitted unit_price,
 * subtotal, tax, or total_amount and strictly validates configured tax & live stock.
 */
export function calculateAuthoritativeSaleTotals(params: {
  catalogProducts: CatalogProductRecord[];
  items: SaleRequestItemInput[];
  discount: number;
  taxPercentage: number | null | undefined;
}): {
  lines: AuthoritativeSaleLine[];
  subtotal: number;
  discount: number;
  tax: number;
  taxPercentageApplied: number;
  totalAmount: number;
} {
  if (
    typeof params.taxPercentage !== 'number' ||
    !Number.isFinite(params.taxPercentage) ||
    params.taxPercentage < 0 ||
    params.taxPercentage > 30
  ) {
    throw new SaleValidationError(
      422,
      'TAX_NOT_CONFIGURED',
      'Configure a valid business tax/GST rate (0% to 30%) in Settings before completing a sale.'
    );
  }

  const productMap = new Map<number, CatalogProductRecord>();
  for (const prod of params.catalogProducts) {
    productMap.set(prod.id, prod);
  }

  let subtotal = 0;
  const lines: AuthoritativeSaleLine[] = [];

  for (const reqItem of params.items) {
    const product = productMap.get(reqItem.product_id);
    if (!product) {
      throw new SaleValidationError(
        404,
        'PRODUCT_NOT_FOUND',
        `Product ID ${reqItem.product_id} was not found.`
      );
    }

    if (!Number.isFinite(product.selling_price) || product.selling_price <= 0) {
      throw new SaleValidationError(
        400,
        'VALIDATION_ERROR',
        `Product "${product.name}" has an invalid selling price.`
      );
    }

    if (!Number.isInteger(product.quantity) || product.quantity < reqItem.quantity) {
      throw new SaleValidationError(
        409,
        'INSUFFICIENT_STOCK',
        `Insufficient stock for "${product.name}". Available: ${product.quantity}, Requested: ${reqItem.quantity}.`
      );
    }

    const unitPrice = roundCurrency(product.selling_price);
    const totalPrice = roundCurrency(unitPrice * reqItem.quantity);
    subtotal = roundCurrency(subtotal + totalPrice);
    lines.push({
      product_id: product.id,
      product_name: product.name,
      quantity: reqItem.quantity,
      unit_price: unitPrice,
      total_price: totalPrice,
    });
  }

  if (params.discount > subtotal) {
    throw new SaleValidationError(
      400,
      'VALIDATION_ERROR',
      'Discount cannot exceed the order subtotal.'
    );
  }

  const taxable = roundCurrency(Math.max(0, subtotal - params.discount));
  const tax = roundCurrency(taxable * (params.taxPercentage / 100));
  const totalAmount = roundCurrency(taxable + tax);

  return {
    lines,
    subtotal,
    discount: roundCurrency(params.discount),
    tax,
    taxPercentageApplied: params.taxPercentage,
    totalAmount,
  };
}

export interface InMemorySaleStore {
  products: CatalogProductRecord[];
  sales: AuthoritativeSaleResult[];
  movements: Array<{
    id: number;
    product_id: number;
    product_name: string;
    movement_type: 'sale';
    quantity: number;
    reference_id: string;
    auth_user_id: string;
  }>;
  taxPercentage: number | null;
  timeZone?: string;
}

/**
 * Reference transactional sale processor used to test atomic multi-item rollback,
 * idempotency replay protection, and server-side total recalculation.
 */
export function executeAtomicInMemorySale(
  store: InMemorySaleStore,
  rawRequest: unknown,
  actor: AuthenticatedUser,
  now: Date = new Date()
): { sale: AuthoritativeSaleResult; idempotentReplay: boolean } {
  const req = validateSaleRequest(rawRequest);

  const existing = store.sales.find(s => s.client_request_id === req.clientRequestId);
  if (existing) {
    return { sale: existing, idempotentReplay: true };
  }

  const totals = calculateAuthoritativeSaleTotals({
    catalogProducts: store.products,
    items: req.items,
    discount: req.discount,
    taxPercentage: store.taxPercentage,
  });

  // Clone products before mutation so any unexpected error cannot partially decrement stock
  const nextProducts = store.products.map(p => ({ ...p }));
  const nextMovements = [...store.movements];

  const nextSaleId = (store.sales.length ? Math.max(...store.sales.map(s => s.id)) : 1000) + 1;
  const yearStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: store.timeZone || 'Asia/Kolkata',
    year: 'numeric',
  }).format(now);
  const invoiceNumber = `INV-${yearStr}-${nextSaleId}`;

  for (const line of totals.lines) {
    const target = nextProducts.find(p => p.id === line.product_id)!;
    target.quantity -= line.quantity;
    target.status =
      target.quantity <= 5
        ? 'Critical'
        : target.quantity <= target.reorder_level
        ? 'Low Stock'
        : 'In Stock';

    nextMovements.unshift({
      id: (nextMovements.length ? Math.max(...nextMovements.map(m => m.id)) : 0) + 1,
      product_id: target.id,
      product_name: target.name,
      movement_type: 'sale',
      quantity: -line.quantity,
      reference_id: invoiceNumber,
      auth_user_id: actor.id,
    });
  }

  const sale: AuthoritativeSaleResult = {
    id: nextSaleId,
    invoice_number: invoiceNumber,
    client_request_id: req.clientRequestId,
    customer_id: req.customer_id,
    customer_name: req.customer_name,
    customer_phone: req.customer_phone,
    customer_email: req.customer_email,
    user_id: null,
    auth_user_id: actor.id,
    user_name: actor.name,
    sale_date: now.toISOString(),
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    tax_percentage_applied: totals.taxPercentageApplied,
    total_amount: totals.totalAmount,
    payment_method: req.payment_method,
    status: 'Paid',
    items: totals.lines,
  };

  store.products = nextProducts;
  store.movements = nextMovements;
  store.sales.unshift(sale);

  return { sale, idempotentReplay: false };
}

export type SalesExecutor = (params: {
  rawBody: unknown;
  actor: AuthenticatedUser;
  userToken: string;
}) => Promise<{ sale: AuthoritativeSaleResult; idempotentReplay?: boolean }>;

export async function executeSupabaseRpcSale(params: {
  rawBody: unknown;
  actor: AuthenticatedUser;
  userToken: string;
  config?: ResolvedSupabaseAuthConfig;
  fetchImpl?: typeof fetch;
}): Promise<{ sale: AuthoritativeSaleResult; idempotentReplay?: boolean }> {
  const validated = validateSaleRequest(params.rawBody);
  const config = params.config ?? resolveSupabaseAuthConfig(process.env);
  if (!config.configured || !config.supabaseOrigin || !config.supabaseApiKey) {
    throw new SaleValidationError(
      503,
      'UPSTREAM_ERROR',
      'Supabase connection is not configured on the server.'
    );
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  let res: globalThis.Response;
  try {
    res = await fetchFn(`${config.supabaseOrigin}/rest/v1/rpc/process_sale`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.supabaseApiKey,
        Authorization: `Bearer ${params.userToken}`,
      },
      body: JSON.stringify({
        p_client_request_id: validated.clientRequestId,
        p_customer_id: validated.customer_id,
        p_customer_name: validated.customer_name,
        p_customer_phone: validated.customer_phone ?? null,
        p_customer_email: validated.customer_email ?? null,
        p_items: validated.items,
        p_discount: validated.discount,
        p_payment_method: validated.payment_method,
        p_user_name: params.actor.name,
      }),
      signal: controller.signal,
    });
  } catch {
    throw new SaleValidationError(
      503,
      'UPSTREAM_ERROR',
      'Could not reach Supabase database service to complete the sale.'
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const code = typeof body?.code === 'string' ? body.code : '';
    const message =
      typeof body?.message === 'string'
        ? body.message
        : `Sale RPC failed (HTTP ${res.status}).`;

    if (res.status === 404 || code === 'PGRST202' || code === '42883') {
      throw new SaleValidationError(
        503,
        'MIGRATION_REQUIRED',
        'Atomic database checkout function process_sale is not installed yet. Run the latest SQL migration in a dev/staging branch before taking live POS orders.'
      );
    }
    if (/insufficient stock/i.test(message)) {
      throw new SaleValidationError(409, 'INSUFFICIENT_STOCK', message);
    }
    if (/tax/i.test(message) && /not configured/i.test(message)) {
      throw new SaleValidationError(422, 'TAX_NOT_CONFIGURED', message);
    }
    if (/not found/i.test(message)) {
      throw new SaleValidationError(404, 'PRODUCT_NOT_FOUND', message);
    }
    if (res.status >= 400 && res.status < 500) {
      throw new SaleValidationError(400, 'VALIDATION_ERROR', message);
    }
    throw new SaleValidationError(502, 'UPSTREAM_ERROR', message);
  }

  const validatedSale = validateAuthoritativeSale(body);
  if (validatedSale.valid === false) {
    throw new SaleValidationError(
      502,
      'UPSTREAM_ERROR',
      `Invalid authoritative sale payload returned by Supabase: ${validatedSale.error}`
    );
  }

  return {
    sale: validatedSale.sale as AuthoritativeSaleResult,
    idempotentReplay: Boolean((body as Record<string, unknown> | null)?.idempotent_replay),
  };
}
