import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import {
  ESTIMATE_DISCLAIMER,
  GeminiServiceError,
  GEMINI_FORECAST_MODEL,
  generateInventoryInsight,
  validateForecastInsightRequest,
} from '../server/geminiForecast.ts';
import { createApiApp } from '../server/app.ts';
import { resolveSupabaseAuthConfig } from '../server/config.ts';
import {
  buildForecastInsightPayload,
  ForecastInsightClientError,
  requestForecastInsights,
} from '../src/services/geminiInsights.ts';
import type { ForecastResult, Product } from '../src/types/index.ts';

const TEST_SUPABASE_ORIGIN = 'https://example-project.supabase.co';
const TEST_JWT_SECRET = 'test-only-super-strong-jwt-signing-secret-32-chars';

function signTestHs256Jwt(
  payloadOverrides: Record<string, unknown> = {},
  secret = TEST_JWT_SECRET
): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' })
  ).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'user-uuid-123',
      aud: 'authenticated',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      email: 'staff@company.example',
      app_metadata: { role: 'staff' },
      exp: now + 3600,
      ...payloadOverrides,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

function makeTestAuthOptions() {
  return {
    config: resolveSupabaseAuthConfig({
      SUPABASE_URL: TEST_SUPABASE_ORIGIN,
      SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
    }),
  };
}

function makeValidPayload() {
  return {
    product: {
      id: 101,
      name: 'Wireless Barcode Scanner',
      sku: 'WBS-101',
      categoryName: 'Hardware',
      currentStock: 8,
      reorderLevel: 12,
      unitCost: 45,
      sellingPrice: 89,
    },
    forecast: {
      horizonDays: 7 as const,
      predictedDemand: 18,
      expectedShortage: 10,
      safetyBuffer: 6,
      recommendedReorder: 16,
      inventoryStatus: 'Forecast Shortage' as const,
      r2: 0.85,
      rmse: 0.8,
      mae: 0.6,
      samplePoints: 15,
    },
    historicalDailyUnits: [
      { date: '2026-05-01', unitsSold: 2 },
      { date: '2026-05-02', unitsSold: 3 },
      { date: '2026-05-03', unitsSold: 1 },
    ],
    catalogSummary: {
      totalProducts: 12,
      lowStockCount: 3,
      outOfStockCount: 1,
    },
  };
}

async function withTestServer(
  app: ReturnType<typeof createApiApp>,
  fn: (baseUrl: string) => Promise<void>
) {
  const server = http.createServer(app);
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    server.close();
    throw new Error('Failed to bind ephemeral test port');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

describe('Gemini forecast validation and privacy minimization', () => {
  it('accepts valid aggregate inventory and sales data', () => {
    const validated = validateForecastInsightRequest(makeValidPayload());
    assert.equal(validated.product.id, 101);
    assert.equal(validated.forecast.horizonDays, 7);
    assert.equal(validated.historicalDailyUnits.length, 3);
    assert.equal(validated.catalogSummary?.totalProducts, 12);
  });

  it('rejects customer personal data fields inside the payload', () => {
    const withPii = {
      ...makeValidPayload(),
      customer_name: 'Jane Doe',
    };
    assert.throws(
      () => validateForecastInsightRequest(withPii),
      (err: unknown) =>
        err instanceof GeminiServiceError &&
        err.status === 400 &&
        err.code === 'VALIDATION_ERROR'
    );

    const nestedPii = makeValidPayload();
    (nestedPii.product as Record<string, unknown>).customer_email =
      'jane@example.com';
    assert.throws(
      () => validateForecastInsightRequest(nestedPii),
      (err: unknown) =>
        err instanceof GeminiServiceError &&
        err.status === 400 &&
        err.code === 'VALIDATION_ERROR'
    );
  });

  it('rejects unsupported horizons and oversized historical series', () => {
    const badHorizon = makeValidPayload();
    (badHorizon.forecast as Record<string, unknown>).horizonDays = 45;
    assert.throws(
      () => validateForecastInsightRequest(badHorizon),
      (err: unknown) =>
        err instanceof GeminiServiceError && err.code === 'VALIDATION_ERROR'
    );

    const oversizedHistory = makeValidPayload();
    oversizedHistory.historicalDailyUnits = Array.from({ length: 91 }, (_, i) => ({
      date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      unitsSold: 1,
    }));
    assert.throws(
      () => validateForecastInsightRequest(oversizedHistory),
      (err: unknown) =>
        err instanceof GeminiServiceError && err.code === 'VALIDATION_ERROR'
    );
  });

  it('builds minimal client payload without customer or user personal data', () => {
    const product: Product = {
      id: 7,
      name: 'Thermal Label Roll',
      sku: 'TLR-07',
      category_id: 2,
      category_name: 'Consumables',
      supplier_id: 1,
      supplier_name: 'Private Supplier Contact Inc',
      cost_price: 5,
      selling_price: 12,
      quantity: 4,
      reorder_level: 10,
      description: 'Thermal labels',
      image_url: '',
      created_at: '2026-01-01',
    };

    const forecast: ForecastResult = {
      product_id: 7,
      product_name: 'Thermal Label Roll',
      sku: 'TLR-07',
      horizon_days: 14,
      predicted_demand: 20,
      current_stock: 4,
      expected_shortage: 16,
      safety_buffer: 5,
      recommended_reorder: 21,
      inventory_status: 'Critical Risk',
      evaluation_metrics: { mae: 0.5, rmse: 0.7, r2: 0.85, sample_points: 15 },
      historical_points: [
        { date: '2026-05-01', displayDate: '1 May', quantity: 2 },
        { date: '2026-05-02', displayDate: '2 May', quantity: 1 },
      ],
      forecast_points: [],
    };

    const payload = buildForecastInsightPayload(product, forecast, [product]);
    const serialized = JSON.stringify(payload);
    assert.equal(serialized.includes('Private Supplier Contact Inc'), false);
    assert.equal(payload.product.id, 7);
    assert.equal(payload.forecast.horizonDays, 14);
    assert.deepEqual(payload.historicalDailyUnits, [
      { date: '2026-05-01', unitsSold: 2 },
      { date: '2026-05-02', unitsSold: 1 },
    ]);
  });
});

describe('Gemini forecast service execution and error mapping', () => {
  it('throws MISSING_API_KEY honestly on empty or weak placeholder keys', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      await assert.rejects(
        () => generateInventoryInsight(makeValidPayload(), { apiKey: '' }),
        (err: unknown) =>
          err instanceof GeminiServiceError &&
          err.status === 503 &&
          err.code === 'MISSING_API_KEY'
      );

      await assert.rejects(
        () =>
          generateInventoryInsight(makeValidPayload(), {
            apiKey: 'your_api_key_placeholder',
          }),
        (err: unknown) =>
          err instanceof GeminiServiceError &&
          err.status === 503 &&
          err.code === 'MISSING_API_KEY'
      );
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('maps quota exhaustion (429) and invalid key (403) honestly', async () => {
    await assert.rejects(
      () =>
        generateInventoryInsight(makeValidPayload(), {
          maxRetries: 0,
          client: {
            models: {
              async generateContent() {
                const err = new Error('RESOURCE_EXHAUSTED: quota exceeded') as Error & {
                  status: number;
                };
                err.status = 429;
                throw err;
              },
            },
          },
        }),
      (err: unknown) =>
        err instanceof GeminiServiceError &&
        err.status === 429 &&
        err.code === 'QUOTA_EXCEEDED'
    );

    await assert.rejects(
      () =>
        generateInventoryInsight(makeValidPayload(), {
          maxRetries: 0,
          client: {
            models: {
              async generateContent() {
                const err = new Error('API_KEY_INVALID') as Error & {
                  status: number;
                };
                err.status = 403;
                throw err;
              },
            },
          },
        }),
      (err: unknown) =>
        err instanceof GeminiServiceError &&
        err.status === 403 &&
        err.code === 'API_KEY_INVALID'
    );
  });

  it('parses valid Gemini structured JSON and tags it as an estimate', async () => {
    let capturedModel = '';
    const result = await generateInventoryInsight(makeValidPayload(), {
      maxRetries: 0,
      client: {
        models: {
          async generateContent(params) {
            capturedModel = String(params.model);
            return {
              text: JSON.stringify({
                executiveSummary: 'Stock is below projected 7-day demand.',
                demandTrendAssessment: 'Steady daily unit sales averaging 2 units/day.',
                estimatedRestockAction: {
                  urgency: 'Immediate',
                  estimatedUnitsRange: '14-18 units (estimate)',
                  timingGuidance: 'Order within 1-2 days',
                  rationale: 'Current stock of 8 is below expected 18-unit demand.',
                },
                keyDrivers: ['Consistent recent daily turnover'],
                risksAndCaveats: ['Small 15-day sample window'],
                confidenceLevel: 'Medium',
                confidenceReason: '3 recent non-zero days in short sample.',
                dataCoverageNote: 'Analyzed 3 daily aggregate points.',
              }),
            };
          },
        },
      },
    });

    assert.equal(capturedModel, GEMINI_FORECAST_MODEL);
    assert.equal(result.isEstimate, true);
    assert.equal(result.disclaimer, ESTIMATE_DISCLAIMER);
    assert.equal(result.estimatedRestockAction.urgency, 'Immediate');
    assert.equal(result.confidenceLevel, 'Medium');
  });
});

describe('Express authenticated /api/forecast/insights HTTP endpoint', () => {
  it('validates authenticated requests, enforces rate limits, and propagates missing key errors', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const app = createApiApp({
      rateLimitWindowMs: 60_000,
      rateLimitMaxRequests: 2,
      authOptions: makeTestAuthOptions(),
      insightOptions: { apiKey: '' },
    });
    const validToken = signTestHs256Jwt();

    try {
      await withTestServer(app, async baseUrl => {
        const healthRes = await fetch(`${baseUrl}/api/health`);
        assert.equal(healthRes.status, 200);
        const healthJson = (await healthRes.json()) as {
          ok: boolean;
          authConfigured: boolean;
          geminiConfigured: boolean;
        };
        assert.equal(healthJson.ok, true);
        assert.equal(healthJson.authConfigured, true);
        assert.equal(healthJson.geminiConfigured, false);

        // Request 1: invalid payload -> 400
        const badRes = await fetch(`${baseUrl}/api/forecast/insights`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
          },
          body: JSON.stringify({ invalid: true }),
        });
        assert.equal(badRes.status, 400);

        // Request 2: valid payload with missing key -> 503
        const missingKeyRes = await fetch(`${baseUrl}/api/forecast/insights`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
          },
          body: JSON.stringify(makeValidPayload()),
        });
        assert.equal(missingKeyRes.status, 503);
        const missingBody = (await missingKeyRes.json()) as { code: string };
        assert.equal(missingBody.code, 'MISSING_API_KEY');

        // Request 3: exceeds rateLimitMaxRequests=2 -> 429
        const rateRes = await fetch(`${baseUrl}/api/forecast/insights`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${validToken}`,
          },
          body: JSON.stringify(makeValidPayload()),
        });
        assert.equal(rateRes.status, 429);
        const rateBody = (await rateRes.json()) as { code: string };
        assert.equal(rateBody.code, 'RATE_LIMITED');
      });
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('rejects signed-out forecast requests (401) and serves signed-in requests (200) cleanly', async () => {
    let generatorCalls = 0;
    const app = createApiApp({
      authOptions: makeTestAuthOptions(),
      insightGenerator: async validated => {
        generatorCalls += 1;
        return {
          model: GEMINI_FORECAST_MODEL,
          generatedAt: '2026-05-10T00:00:00.000Z',
          isEstimate: true,
          disclaimer: ESTIMATE_DISCLAIMER,
          executiveSummary: `Advisory estimate for ${validated.product.name}.`,
          demandTrendAssessment: 'Steady demand trajectory.',
          estimatedRestockAction: {
            urgency: 'Soon',
            estimatedUnitsRange: '12-16 units',
            timingGuidance: 'Order within 3 days',
            rationale: 'Projected demand exceeds available units.',
          },
          keyDrivers: ['Consistent daily turnover'],
          risksAndCaveats: ['Short history window'],
          confidenceLevel: 'Medium',
          confidenceReason: 'Limited 15-day sample.',
          dataCoverageNote: '3 daily points.',
        };
      },
    });
    const validToken = signTestHs256Jwt();

    await withTestServer(app, async baseUrl => {
      // Signed-out HTTP call must fail before insightGenerator is called
      const signedOutRes = await fetch(`${baseUrl}/api/forecast/insights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(makeValidPayload()),
      });
      assert.equal(signedOutRes.status, 401);
      assert.equal(generatorCalls, 0);

      // Signed-in HTTP call with verified bearer token succeeds
      const signedInRes = await fetch(`${baseUrl}/api/forecast/insights`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${validToken}`,
        },
        body: JSON.stringify(makeValidPayload()),
      });
      assert.equal(signedInRes.status, 200);
      const body = (await signedInRes.json()) as {
        isEstimate: boolean;
        disclaimer: string;
        executiveSummary: string;
      };
      assert.equal(body.isEstimate, true);
      assert.equal(body.disclaimer, ESTIMATE_DISCLAIMER);
      assert.match(body.executiveSummary, /Wireless Barcode Scanner/);
      assert.equal(generatorCalls, 1);
    });
  });

  it('rejects malformed JSON, missing fields, negative quantities, and invalid dates with 400', async () => {
    const app = createApiApp({
      authOptions: makeTestAuthOptions(),
      insightGenerator: async () => {
        throw new Error('Should not run on invalid input');
      },
    });
    const validToken = signTestHs256Jwt();

    await withTestServer(app, async baseUrl => {
      const malformedRes = await fetch(`${baseUrl}/api/forecast/insights`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${validToken}`,
        },
        body: '{"product": ',
      });
      assert.equal(malformedRes.status, 400);

      const negativeStock = makeValidPayload();
      negativeStock.product.currentStock = -5;
      const negRes = await fetch(`${baseUrl}/api/forecast/insights`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${validToken}`,
        },
        body: JSON.stringify(negativeStock),
      });
      assert.equal(negRes.status, 400);

      const badDate = makeValidPayload();
      badDate.historicalDailyUnits = [{ date: '05/01/2026', unitsSold: 2 }];
      const dateRes = await fetch(`${baseUrl}/api/forecast/insights`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${validToken}`,
        },
        body: JSON.stringify(badDate),
      });
      assert.equal(dateRes.status, 400);
    });
  });
});

describe('Client requestForecastInsights signed-out vs signed-in guard', () => {
  it('blocks signed-out calls locally without calling fetch and attaches Bearer header when signed in', async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    let capturedAuthHeader: string | null = null;

    globalThis.fetch = (async (_input, init) => {
      fetchCalls += 1;
      const headers = new Headers(init?.headers);
      capturedAuthHeader = headers.get('Authorization');
      return new Response(
        JSON.stringify({
          model: GEMINI_FORECAST_MODEL,
          generatedAt: '2026-05-10T00:00:00.000Z',
          isEstimate: true,
          disclaimer: ESTIMATE_DISCLAIMER,
          executiveSummary: 'Signed-in estimate.',
          demandTrendAssessment: 'Stable.',
          estimatedRestockAction: {
            urgency: 'Monitor',
            estimatedUnitsRange: '5-8 units',
            timingGuidance: 'Review next week',
            rationale: 'Adequate buffer.',
          },
          keyDrivers: [],
          risksAndCaveats: [],
          confidenceLevel: 'Low',
          confidenceReason: 'Short window.',
          dataCoverageNote: '3 days.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      for (const emptyToken of [null, undefined, '', '   ']) {
        await assert.rejects(
          () => requestForecastInsights(makeValidPayload(), emptyToken),
          (err: unknown) =>
            err instanceof ForecastInsightClientError &&
            err.status === 401 &&
            err.code === 'UNAUTHORIZED'
        );
      }
      assert.equal(fetchCalls, 0);

      const result = await requestForecastInsights(
        makeValidPayload(),
        'verified-session-jwt'
      );
      assert.equal(fetchCalls, 1);
      assert.equal(capturedAuthHeader, 'Bearer verified-session-jwt');
      assert.equal(result.isEstimate, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

