import type { Product, ForecastResult } from '../types';
import type {
  ForecastHorizonDays,
  ForecastInsightErrorResponse,
  ForecastInsightRequest,
  ForecastInsightResult,
} from '../types/gemini';
import { buildApiUrl } from '../utils/apiConfig.ts';

export class ForecastInsightClientError extends Error {
  public readonly status: number;
  public readonly code: ForecastInsightErrorResponse['code'] | 'NETWORK_ERROR';
  public readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: ForecastInsightErrorResponse['code'] | 'NETWORK_ERROR',
    message: string,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ForecastInsightClientError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Builds the minimum aggregate payload needed for Gemini demand insights.
 * Never reads or forwards customer names, emails, phones, addresses, or user identities.
 */
export function buildForecastInsightPayload(
  product: Product,
  forecast: ForecastResult,
  allProducts: Product[] = []
): ForecastInsightRequest {
  const horizon: ForecastHorizonDays =
    forecast.horizon_days === 14 || forecast.horizon_days === 30
      ? forecast.horizon_days
      : 7;

  const historicalDailyUnits = forecast.historical_points.slice(-90).map(pt => ({
    date: pt.date.slice(0, 10),
    unitsSold: Math.max(0, Number(pt.quantity) || 0),
  }));

  const catalogSummary =
    allProducts.length > 0
      ? {
          totalProducts: allProducts.length,
          lowStockCount: allProducts.filter(
            p => p.quantity > 0 && p.quantity <= p.reorder_level
          ).length,
          outOfStockCount: allProducts.filter(p => p.quantity <= 0).length,
        }
      : undefined;

  return {
    product: {
      id: product.id,
      name: product.name,
      sku: product.sku,
      categoryName: product.category_name || 'Uncategorized',
      currentStock: Math.max(0, Number(product.quantity) || 0),
      reorderLevel: Math.max(0, Number(product.reorder_level) || 0),
      unitCost: Math.max(0, Number(product.cost_price) || 0),
      sellingPrice: Math.max(0, Number(product.selling_price) || 0),
    },
    forecast: {
      horizonDays: horizon,
      predictedDemand: Math.max(0, Number(forecast.predicted_demand) || 0),
      expectedShortage: Math.max(0, Number(forecast.expected_shortage) || 0),
      safetyBuffer: Math.max(0, Number(forecast.safety_buffer) || 0),
      recommendedReorder: Math.max(0, Number(forecast.recommended_reorder) || 0),
      inventoryStatus: forecast.inventory_status,
      r2: Number(forecast.evaluation_metrics.r2) || 0,
      rmse: Math.max(0, Number(forecast.evaluation_metrics.rmse) || 0),
      mae: Math.max(0, Number(forecast.evaluation_metrics.mae) || 0),
      samplePoints: Math.max(0, Number(forecast.evaluation_metrics.sample_points) || 0),
    },
    historicalDailyUnits,
    ...(catalogSummary ? { catalogSummary } : {}),
  };
}

export async function requestForecastInsights(
  payload: ForecastInsightRequest,
  accessToken: string | null | undefined,
  signal?: AbortSignal
): Promise<ForecastInsightResult> {
  const token = typeof accessToken === 'string' ? accessToken.trim() : '';
  if (!token) {
    throw new ForecastInsightClientError(
      401,
      'UNAUTHORIZED',
      'You must be signed in with a verified session to generate Gemini AI insights.'
    );
  }

  let response: Response;
  try {
    response = await fetch(buildApiUrl('/api/forecast/insights'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    throw new ForecastInsightClientError(
      0,
      'NETWORK_ERROR',
      'Could not reach the server AI insights endpoint. Check that the backend server is running and try again.'
    );
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    throw new ForecastInsightClientError(
      response.status,
      'UPSTREAM_ERROR',
      `Server returned an unreadable response (HTTP ${response.status}).`
    );
  }

  if (!response.ok) {
    const errBody = (data ?? {}) as Partial<ForecastInsightErrorResponse>;
    throw new ForecastInsightClientError(
      response.status,
      errBody.code ?? 'UPSTREAM_ERROR',
      errBody.error || `AI insights request failed (HTTP ${response.status}).`,
      errBody.retryAfterSeconds
    );
  }

  return data as ForecastInsightResult;
}
