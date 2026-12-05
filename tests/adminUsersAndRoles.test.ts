import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { createApiApp } from '../server/app.ts';
import { resolveSupabaseAuthConfig } from '../server/config.ts';
import {
  evaluateSettingsReadiness,
  validateProductFormInput,
} from '../src/utils/analytics.ts';

const TEST_SUPABASE_ORIGIN = 'https://auth-common-test.supabase.co';
const TEST_JWT_SECRET = 'common-dashboard-jwt-secret-at-least-32-chars-long';

function signJwt(params: { sub: string; name?: string }): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      sub: params.sub,
      aud: 'authenticated',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      email: `${params.sub}@company.example`,
      user_metadata: {
        full_name: params.name ?? params.sub,
      },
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

describe('Removal of Owner/Staff RBAC routes & common authenticated access', () => {
  it('no longer exposes /api/admin/users* management endpoints and omits adminApiConfigured from /api/health', async () => {
    const app = createApiApp({
      authOptions: {
        config: resolveSupabaseAuthConfig({
          SUPABASE_URL: TEST_SUPABASE_ORIGIN,
          SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
        }),
      },
    });

    const userToken = signJwt({ sub: 'authenticated-user-1', name: 'Inventory User' });

    await withServer(app, async baseUrl => {
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthBody = (await healthRes.json()) as Record<string, unknown>;
      assert.equal(healthBody.ok, true);
      assert.equal(healthBody.authConfigured, true);
      assert.equal('adminApiConfigured' in healthBody, false);

      for (const req of [
        { method: 'GET', url: `${baseUrl}/api/admin/users` },
        {
          method: 'POST',
          url: `${baseUrl}/api/admin/users/invite`,
          body: JSON.stringify({ email: 'new@company.example' }),
        },
        {
          method: 'PATCH',
          url: `${baseUrl}/api/admin/users/user-2`,
          body: JSON.stringify({ status: 'active' }),
        },
      ]) {
        const res = await fetch(req.url, {
          method: req.method,
          headers: {
            Authorization: `Bearer ${userToken}`,
            ...(req.body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: req.body,
        });
        assert.equal(res.status, 404);
      }
    });
  });

  it('verifies authenticated users on /api/auth/me without any role fields and rejects anonymous callers with 401', async () => {
    const app = createApiApp({
      authOptions: {
        config: resolveSupabaseAuthConfig({
          SUPABASE_URL: TEST_SUPABASE_ORIGIN,
          SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
        }),
      },
    });

    const userToken = signJwt({ sub: 'google-user-42', name: 'Store Operator' });

    await withServer(app, async baseUrl => {
      const anonMe = await fetch(`${baseUrl}/api/auth/me`);
      assert.equal(anonMe.status, 401);

      const authMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${userToken}` },
      });
      assert.equal(authMe.status, 200);
      const meJson = (await authMe.json()) as {
        authenticated: boolean;
        user: Record<string, unknown>;
      };
      assert.equal(meJson.authenticated, true);
      assert.equal(meJson.user.id, 'google-user-42');
      assert.equal(meJson.user.email, 'google-user-42@company.example');
      assert.equal(meJson.user.name, 'Store Operator');
      assert.equal('role' in meJson.user, false);
      assert.equal('roleLabel' in meJson.user, false);
    });
  });

  it('no longer exposes POST /api/auth/role endpoint', async () => {
    const app = createApiApp({
      authOptions: {
        config: resolveSupabaseAuthConfig({
          SUPABASE_URL: TEST_SUPABASE_ORIGIN,
          SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
        }),
      },
    });

    const userToken = signJwt({ sub: 'google-user-42', name: 'Store Operator' });

    await withServer(app, async baseUrl => {
      const roleRes = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ role: 'owner' }),
      });
      assert.equal(roleRes.status, 404);
    });
  });
});

describe('Product prerequisites, SKU uniqueness & Settings readiness validation', () => {
  it('blocks product creation when categories or suppliers are empty, SKU collides case-insensitively, or numeric values are invalid', () => {
    const emptyListsErrors = validateProductFormInput({
      name: 'Scanner',
      sku: 'SCN-01',
      category_id: 0,
      supplier_id: 0,
      cost_price: 50,
      selling_price: 100,
      quantity: 5,
      reorder_level: 2,
      categories: [],
      suppliers: [],
      existingProducts: [],
    });
    assert.ok(emptyListsErrors.category_id);
    assert.ok(emptyListsErrors.supplier_id);

    const dupSkuAndNumbers = validateProductFormInput({
      name: 'Scanner v2',
      sku: '  scn-01 ',
      category_id: 1,
      supplier_id: 1,
      cost_price: -5,
      selling_price: 0,
      quantity: 2.5,
      reorder_level: -1,
      categories: [{ id: 1, name: 'Hardware', description: '' }],
      suppliers: [
        {
          id: 1,
          name: 'Supplier One',
          contact_person: 'Alex',
          email: 'a@s.example',
          phone: '1234567890',
          address: 'City',
          status: 'active',
        },
      ],
      existingProducts: [
        {
          id: 10,
          name: 'Scanner v1',
          sku: 'SCN-01',
          category_id: 1,
          supplier_id: 1,
          cost_price: 40,
          selling_price: 90,
          quantity: 4,
          reorder_level: 2,
          description: '',
          image_url: '',
          created_at: '2026-01-01',
        },
      ],
    });
    assert.ok(dupSkuAndNumbers.sku);
    assert.ok(dupSkuAndNumbers.cost_price);
    assert.ok(dupSkuAndNumbers.selling_price);
    assert.ok(dupSkuAndNumbers.quantity);
    assert.ok(dupSkuAndNumbers.reorder_level);
  });

  it('requires explicit tax_percentage (0% valid, null incomplete) and store metadata before invoice readiness', () => {
    const missingTax = evaluateSettingsReadiness({
      business_name: 'My Store',
      phone: '9999999999',
      email: 'billing@mystore.example',
      address: '123 Market St',
      tax_percentage: null,
    });
    assert.equal(missingTax.isBusinessConfigured, true);
    assert.equal(missingTax.isTaxConfigured, false);
    assert.equal(missingTax.isInvoiceReady, false);

    const taxExempt = evaluateSettingsReadiness({
      business_name: 'My Store',
      phone: '9999999999',
      email: 'billing@mystore.example',
      address: '123 Market St',
      tax_percentage: 0,
    });
    assert.equal(taxExempt.isBusinessConfigured, true);
    assert.equal(taxExempt.isTaxConfigured, true);
    assert.equal(taxExempt.isInvoiceReady, true);
    assert.deepEqual(taxExempt.missingFields, []);
  });
});
