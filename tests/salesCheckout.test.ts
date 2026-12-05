import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { createApiApp } from '../server/app.ts';
import type { AuthenticatedUser } from '../server/auth.ts';
import { resolveSupabaseAuthConfig } from '../server/config.ts';
import {
  calculateAuthoritativeSaleTotals,
  executeAtomicInMemorySale,
  executeSupabaseRpcSale,
  SaleValidationError,
  type InMemorySaleStore,
} from '../server/sales.ts';

const TEST_SUPABASE_ORIGIN = 'https://sales-test.supabase.co';
const TEST_JWT_SECRET = 'sales-test-jwt-secret-key-at-least-32-chars-long';

function signAuthenticatedJwt(sub = 'auth-user-1'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      aud: 'authenticated',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      email: 'operator@company.example',
      user_metadata: { full_name: 'POS Operator' },
      exp: now + 3600,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TEST_JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

async function withServer(
  app: ReturnType<typeof createApiApp>,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    server.close();
    throw new Error('Failed to start test HTTP server');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

function makeSampleStore(taxPercentage: number | null = 12): InMemorySaleStore {
  return {
    products: [
      { id: 1, name: 'USB-C Hub', selling_price: 500, quantity: 10, reorder_level: 3 },
      { id: 2, name: 'Thermal Paper Roll', selling_price: 100, quantity: 5, reorder_level: 2 },
    ],
    sales: [],
    movements: [],
    taxPercentage,
    timeZone: 'Asia/Kolkata',
  };
}

const TEST_ACTOR: AuthenticatedUser = {
  id: 'auth-user-1',
  email: 'operator@company.example',
  name: 'POS Operator',
  authSource: 'supabase-jwt',
};

describe('POST /api/sales HTTP authentication, validation & authoritative math', () => {
  it('rejects anonymous requests with 401 and invalid payloads from authenticated users with 400', async () => {
    const store = makeSampleStore(5);
    const app = createApiApp({
      authOptions: {
        config: resolveSupabaseAuthConfig({
          SUPABASE_URL: TEST_SUPABASE_ORIGIN,
          SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
        }),
      },
      salesExecutor: async ({ rawBody, actor }) =>
        executeAtomicInMemorySale(store, rawBody, actor),
    });

    const token = signAuthenticatedJwt();

    await withServer(app, async baseUrl => {
      const anonRes = await fetch(`${baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_request_id: 'req-anon-1234',
          items: [{ product_id: 1, quantity: 1 }],
          payment_method: 'Cash',
        }),
      });
      assert.equal(anonRes.status, 401);

      const invalidPayloads = [
        { items: [{ product_id: 1, quantity: 1 }], payment_method: 'Cash' }, // missing client_request_id
        { client_request_id: 'req-empty-1234', items: [], payment_method: 'Cash' }, // empty items
        {
          client_request_id: 'req-negqty-1234',
          items: [{ product_id: 1, quantity: -2 }],
          payment_method: 'Cash',
        },
        {
          client_request_id: 'req-floatqty-1234',
          items: [{ product_id: 1, quantity: 1.5 }],
          payment_method: 'Cash',
        },
        {
          client_request_id: 'req-negdisc-1234',
          items: [{ product_id: 1, quantity: 1 }],
          discount: -10,
          payment_method: 'Cash',
        },
        {
          client_request_id: 'req-badmethod-1234',
          items: [{ product_id: 1, quantity: 1 }],
          payment_method: 'Bitcoin',
        },
      ];

      for (const payload of invalidPayloads) {
        const res = await fetch(`${baseUrl}/api/sales`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 400);
        const body = (await res.json()) as { code: string };
        assert.equal(body.code, 'VALIDATION_ERROR');
      }
    });
  });

  it('ignores client-supplied price/tax/total overrides and prevents double-submit stock deduction via client_request_id', async () => {
    const store = makeSampleStore(12);
    const app = createApiApp({
      authOptions: {
        config: resolveSupabaseAuthConfig({
          SUPABASE_URL: TEST_SUPABASE_ORIGIN,
          SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
        }),
      },
      salesExecutor: async ({ rawBody, actor }) =>
        executeAtomicInMemorySale(store, rawBody, actor, new Date('2026-06-15T10:00:00Z')),
    });

    const token = signAuthenticatedJwt();
    const tamperedPayload = {
      client_request_id: 'idempotent-checkout-abc-999',
      customer_id: null,
      customer_name: 'Walk-in Customer',
      items: [{ product_id: 1, quantity: 2, unit_price: 1 }], // client tries unit_price: 1
      discount: 100,
      payment_method: 'UPI',
      subtotal: 2,
      tax: 0,
      total_amount: 2, // client tries to spoof total_amount: 2
    };

    await withServer(app, async baseUrl => {
      const firstRes = await fetch(`${baseUrl}/api/sales`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(tamperedPayload),
      });
      assert.equal(firstRes.status, 201);
      const firstJson = (await firstRes.json()) as {
        sale: { subtotal: number; discount: number; tax: number; tax_percentage_applied: number; total_amount: number };
        idempotentReplay: boolean;
      };
      assert.equal(firstJson.idempotentReplay, false);
      // Authoritative: 2 * 500 = 1000 subtotal; - 100 discount = 900 taxable; 12% tax = 108; total = 1008
      assert.equal(firstJson.sale.subtotal, 1000);
      assert.equal(firstJson.sale.discount, 100);
      assert.equal(firstJson.sale.tax, 108);
      assert.equal(firstJson.sale.tax_percentage_applied, 12);
      assert.equal(firstJson.sale.total_amount, 1008);
      assert.equal(store.products[0].quantity, 8);

      // Replay with identical client_request_id returns 200 and does NOT deduct stock again
      const replayRes = await fetch(`${baseUrl}/api/sales`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(tamperedPayload),
      });
      assert.equal(replayRes.status, 200);
      const replayJson = (await replayRes.json()) as { idempotentReplay: boolean };
      assert.equal(replayJson.idempotentReplay, true);
      assert.equal(store.products[0].quantity, 8);
      assert.equal(store.sales.length, 1);
      assert.equal(store.movements.length, 1);
    });
  });

  it('distinguishes explicit 0% tax-exempt sales from unconfigured null tax settings', () => {
    const zeroTaxTotals = calculateAuthoritativeSaleTotals({
      catalogProducts: [{ id: 1, name: 'Book', selling_price: 250, quantity: 10, reorder_level: 2 }],
      items: [{ product_id: 1, quantity: 2 }],
      discount: 0,
      taxPercentage: 0,
    });
    assert.equal(zeroTaxTotals.taxPercentageApplied, 0);
    assert.equal(zeroTaxTotals.tax, 0);
    assert.equal(zeroTaxTotals.totalAmount, 500);

    assert.throws(
      () =>
        calculateAuthoritativeSaleTotals({
          catalogProducts: [{ id: 1, name: 'Book', selling_price: 250, quantity: 10, reorder_level: 2 }],
          items: [{ product_id: 1, quantity: 2 }],
          discount: 0,
          taxPercentage: null,
        }),
      (err: unknown) =>
        err instanceof SaleValidationError &&
        err.status === 422 &&
        err.code === 'TAX_NOT_CONFIGURED'
    );
  });

  it('merges duplicate product_id lines and performs atomic rollback when a later line exceeds stock', () => {
    const store = makeSampleStore(5);

    // Split lines: 3 + 3 = 6 against stock 5 on product_id 2 must fail with 409 INSUFFICIENT_STOCK
    assert.throws(
      () =>
        executeAtomicInMemorySale(
          store,
          {
            client_request_id: 'split-lines-oversell-check',
            items: [
              { product_id: 2, quantity: 3 },
              { product_id: 2, quantity: 3 },
            ],
            discount: 0,
            payment_method: 'Cash',
          },
          TEST_ACTOR
        ),
      (err: unknown) =>
        err instanceof SaleValidationError &&
        err.status === 409 &&
        err.code === 'INSUFFICIENT_STOCK'
    );

    // Multi-item order: item 1 has sufficient stock (10), item 2 exceeds stock (5 < 8) -> neither mutates
    assert.throws(
      () =>
        executeAtomicInMemorySale(
          store,
          {
            client_request_id: 'atomic-rollback-check-01',
            items: [
              { product_id: 1, quantity: 4 },
              { product_id: 2, quantity: 8 },
            ],
            discount: 0,
            payment_method: 'Card',
          },
          TEST_ACTOR
        ),
      (err: unknown) =>
        err instanceof SaleValidationError &&
        err.status === 409 &&
        err.code === 'INSUFFICIENT_STOCK'
    );

    assert.equal(store.products[0].quantity, 10);
    assert.equal(store.products[1].quantity, 5);
    assert.equal(store.sales.length, 0);
    assert.equal(store.movements.length, 0);
  });

  it('maps Supabase process_sale RPC errors cleanly (PGRST202 -> 503, stock -> 409, tax -> 422) and returns RPC sale on success', async () => {
    const config = resolveSupabaseAuthConfig({
      SUPABASE_URL: TEST_SUPABASE_ORIGIN,
      SUPABASE_ANON_KEY: 'sb_publishable_test_anon_key',
    });

    const validBody = {
      client_request_id: 'rpc-test-request-1234',
      items: [{ product_id: 1, quantity: 2 }],
      discount: 0,
      payment_method: 'Cash',
    };

    await assert.rejects(
      () =>
        executeSupabaseRpcSale({
          rawBody: validBody,
          actor: TEST_ACTOR,
          userToken: 'user-jwt',
          config,
          fetchImpl: async () =>
            new Response(JSON.stringify({ code: 'PGRST202', message: 'Function not found' }), {
              status: 404,
            }),
        }),
      (err: unknown) =>
        err instanceof SaleValidationError &&
        err.status === 503 &&
        err.code === 'MIGRATION_REQUIRED'
    );

    await assert.rejects(
      () =>
        executeSupabaseRpcSale({
          rawBody: validBody,
          actor: TEST_ACTOR,
          userToken: 'user-jwt',
          config,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({ message: 'Insufficient stock for "USB-C Hub". Available: 1, Requested: 2.' }),
              { status: 400 }
            ),
        }),
      (err: unknown) =>
        err instanceof SaleValidationError &&
        err.status === 409 &&
        err.code === 'INSUFFICIENT_STOCK'
    );

    await assert.rejects(
      () =>
        executeSupabaseRpcSale({
          rawBody: validBody,
          actor: TEST_ACTOR,
          userToken: 'user-jwt',
          config,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({ message: 'Business tax rate is not configured in business_settings.' }),
              { status: 400 }
            ),
        }),
      (err: unknown) =>
        err instanceof SaleValidationError &&
        err.status === 422 &&
        err.code === 'TAX_NOT_CONFIGURED'
    );

    const okResult = await executeSupabaseRpcSale({
      rawBody: validBody,
      actor: TEST_ACTOR,
      userToken: 'user-jwt',
      config,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            id: 42,
            invoice_number: 'INV-2026-42',
            client_request_id: 'rpc-test-request-1234',
            customer_name: 'Walk-in Customer',
            sale_date: '2026-06-15T10:00:00.000Z',
            subtotal: 1000,
            discount: 0,
            tax: 120,
            tax_percentage_applied: 12,
            total_amount: 1120,
            payment_method: 'Cash',
            status: 'Paid',
            items: [
              {
                product_id: 1,
                product_name: 'USB-C Hub',
                quantity: 2,
                unit_price: 500,
                total_price: 1000,
              },
            ],
            idempotent_replay: false,
          }),
          { status: 200 }
        ),
    });
    assert.equal(okResult.sale.invoice_number, 'INV-2026-42');
    assert.equal(okResult.idempotentReplay, false);

    // Reject malformed or mathematically mismatched RPC response at runtime
    await assert.rejects(
      () =>
        executeSupabaseRpcSale({
          rawBody: validBody,
          actor: TEST_ACTOR,
          userToken: 'user-jwt',
          config,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                id: 43,
                invoice_number: 'INV-2026-43',
                customer_name: 'Walk-in Customer',
                sale_date: '2026-06-15T10:00:00.000Z',
                subtotal: 1000,
                discount: 0,
                tax: 120,
                total_amount: 9999, // tampered mismatch
                payment_method: 'Cash',
                status: 'Paid',
                items: [],
              }),
              { status: 200 }
            ),
        }),
      (err: unknown) =>
        err instanceof SaleValidationError &&
        err.status === 502 &&
        err.code === 'UPSTREAM_ERROR'
    );
  });

  it('ensures client InventoryContext neither sends expected_tax_percentage nor exposes ambiguous resetDatabase', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const ctxSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/context/InventoryContext.tsx'),
      'utf8'
    );
    assert.equal(ctxSource.includes('expected_tax_percentage'), false);
    assert.equal(ctxSource.includes('resetDatabase'), false);
    assert.ok(ctxSource.includes('validateAuthoritativeSale'));
  });
});
