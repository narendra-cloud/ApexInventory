import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { resolveGeminiApiKey } from './config.ts';
import type {
  CatalogAggregateSummary,
  ForecastHorizonDays,
  ForecastInsightErrorResponse,
  ForecastInsightRequest,
  ForecastInsightResult,
  HistoricalDailyUnitPoint,
  InventoryStatus,
} from '../src/types/gemini.ts';

export const GEMINI_FORECAST_MODEL = 'gemini-4-hydrogen';

export const ESTIMATE_DISCLAIMER =
  'AI insights are analytical estimates derived from current inventory and aggregate daily unit sales—not guaranteed predictions. Inventory quantities are never changed automatically.';

const FORBIDDEN_PII_KEYS = new Set([
  'customer',
  'customers',
  'customer_id',
  'customerid',
  'customer_name',
  'customername',
  'customer_email',
  'customeremail',
  'customer_phone',
  'customerphone',
  'email',
  'phone',
  'address',
  'user',
  'users',
  'user_name',
  'username',
  'sales',
  'invoice',
  'invoice_number',
]);

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  'product',
  'forecast',
  'historicalDailyUnits',
  'catalogSummary',
]);

const ALLOWED_HORIZONS = new Set<number>([7, 14, 30]);
const ALLOWED_STATUSES = new Set<string>([
  'Healthy Stock',
  'Forecast Shortage',
  'Critical Risk',
]);

export class GeminiServiceError extends Error {
  public readonly status: number;
  public readonly code: ForecastInsightErrorResponse['code'];
  public readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: ForecastInsightErrorResponse['code'],
    message: string,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'GeminiServiceError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertNoForbiddenKeys(obj: Record<string, unknown>, path: string): void {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
      throw new GeminiServiceError(
        400,
        'VALIDATION_ERROR',
        `Disallowed personal or raw transactional field "${path}.${key}" cannot be sent to Gemini.`
      );
    }
  }
}

function readFiniteNumber(
  value: unknown,
  field: string,
  min: number,
  max: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      `Field "${field}" must be a finite number.`
    );
  }
  if (value < min || value > max) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      `Field "${field}" must be between ${min} and ${max}.`
    );
  }
  return value;
}

function readBoundedString(
  value: unknown,
  field: string,
  maxLength: number,
  allowEmpty = false
): string {
  if (typeof value !== 'string') {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      `Field "${field}" must be a string.`
    );
  }
  const trimmed = value.trim();
  if (!allowEmpty && trimmed.length === 0) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      `Field "${field}" cannot be empty.`
    );
  }
  if (trimmed.length > maxLength) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      `Field "${field}" exceeds maximum length of ${maxLength} characters.`
    );
  }
  return trimmed;
}

export function validateForecastInsightRequest(
  raw: unknown
): ForecastInsightRequest {
  if (!isPlainObject(raw)) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Request body must be a JSON object.'
    );
  }

  assertNoForbiddenKeys(raw, 'body');
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      throw new GeminiServiceError(
        400,
        'VALIDATION_ERROR',
        `Unexpected field "${key}" in request body.`
      );
    }
  }

  if (!isPlainObject(raw.product)) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Field "product" is required.'
    );
  }
  assertNoForbiddenKeys(raw.product, 'product');

  const product = {
    id: Math.trunc(readFiniteNumber(raw.product.id, 'product.id', 1, 1_000_000_000)),
    name: readBoundedString(raw.product.name, 'product.name', 120),
    sku: readBoundedString(raw.product.sku, 'product.sku', 64),
    categoryName:
      raw.product.categoryName === undefined || raw.product.categoryName === ''
        ? 'Uncategorized'
        : readBoundedString(raw.product.categoryName, 'product.categoryName', 80, true),
    currentStock: readFiniteNumber(
      raw.product.currentStock,
      'product.currentStock',
      0,
      1_000_000
    ),
    reorderLevel: readFiniteNumber(
      raw.product.reorderLevel,
      'product.reorderLevel',
      0,
      1_000_000
    ),
    unitCost: readFiniteNumber(
      raw.product.unitCost,
      'product.unitCost',
      0,
      10_000_000
    ),
    sellingPrice: readFiniteNumber(
      raw.product.sellingPrice,
      'product.sellingPrice',
      0,
      10_000_000
    ),
  };

  if (!isPlainObject(raw.forecast)) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Field "forecast" is required.'
    );
  }
  assertNoForbiddenKeys(raw.forecast, 'forecast');

  const horizonRaw = readFiniteNumber(
    raw.forecast.horizonDays,
    'forecast.horizonDays',
    7,
    30
  );
  if (!ALLOWED_HORIZONS.has(horizonRaw)) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Field "forecast.horizonDays" must be 7, 14, or 30.'
    );
  }

  const statusRaw = readBoundedString(
    raw.forecast.inventoryStatus,
    'forecast.inventoryStatus',
    32
  );
  if (!ALLOWED_STATUSES.has(statusRaw)) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Field "forecast.inventoryStatus" has an unsupported value.'
    );
  }

  const forecast = {
    horizonDays: horizonRaw as ForecastHorizonDays,
    predictedDemand: readFiniteNumber(
      raw.forecast.predictedDemand,
      'forecast.predictedDemand',
      0,
      10_000_000
    ),
    expectedShortage: readFiniteNumber(
      raw.forecast.expectedShortage,
      'forecast.expectedShortage',
      0,
      10_000_000
    ),
    safetyBuffer: readFiniteNumber(
      raw.forecast.safetyBuffer,
      'forecast.safetyBuffer',
      0,
      1_000_000
    ),
    recommendedReorder: readFiniteNumber(
      raw.forecast.recommendedReorder,
      'forecast.recommendedReorder',
      0,
      10_000_000
    ),
    inventoryStatus: statusRaw as InventoryStatus,
    r2: readFiniteNumber(raw.forecast.r2, 'forecast.r2', -10, 1),
    rmse: readFiniteNumber(raw.forecast.rmse, 'forecast.rmse', 0, 1_000_000),
    mae: readFiniteNumber(raw.forecast.mae, 'forecast.mae', 0, 1_000_000),
    samplePoints: Math.trunc(
      readFiniteNumber(raw.forecast.samplePoints, 'forecast.samplePoints', 0, 365)
    ),
  };

  if (!Array.isArray(raw.historicalDailyUnits)) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Field "historicalDailyUnits" must be an array.'
    );
  }
  if (raw.historicalDailyUnits.length > 90) {
    throw new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Field "historicalDailyUnits" cannot contain more than 90 daily aggregates.'
    );
  }

  const historicalDailyUnits: HistoricalDailyUnitPoint[] =
    raw.historicalDailyUnits.map((entry, idx) => {
      if (!isPlainObject(entry)) {
        throw new GeminiServiceError(
          400,
          'VALIDATION_ERROR',
          `historicalDailyUnits[${idx}] must be an object.`
        );
      }
      assertNoForbiddenKeys(entry, `historicalDailyUnits[${idx}]`);
      const date = readBoundedString(
        entry.date,
        `historicalDailyUnits[${idx}].date`,
        16
      );
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new GeminiServiceError(
          400,
          'VALIDATION_ERROR',
          `historicalDailyUnits[${idx}].date must use YYYY-MM-DD format.`
        );
      }
      const unitsSold = readFiniteNumber(
        entry.unitsSold,
        `historicalDailyUnits[${idx}].unitsSold`,
        0,
        1_000_000
      );
      return { date, unitsSold };
    });

  let catalogSummary: CatalogAggregateSummary | undefined;
  if (raw.catalogSummary !== undefined) {
    if (!isPlainObject(raw.catalogSummary)) {
      throw new GeminiServiceError(
        400,
        'VALIDATION_ERROR',
        'Field "catalogSummary" must be an object when provided.'
      );
    }
    assertNoForbiddenKeys(raw.catalogSummary, 'catalogSummary');
    catalogSummary = {
      totalProducts: Math.trunc(
        readFiniteNumber(
          raw.catalogSummary.totalProducts,
          'catalogSummary.totalProducts',
          0,
          100_000
        )
      ),
      lowStockCount: Math.trunc(
        readFiniteNumber(
          raw.catalogSummary.lowStockCount,
          'catalogSummary.lowStockCount',
          0,
          100_000
        )
      ),
      outOfStockCount: Math.trunc(
        readFiniteNumber(
          raw.catalogSummary.outOfStockCount,
          'catalogSummary.outOfStockCount',
          0,
          100_000
        )
      ),
    };
  }

  return {
    product,
    forecast,
    historicalDailyUnits,
    catalogSummary,
  };
}

export function buildAggregateForecastPrompt(
  input: ForecastInsightRequest
): string {
  const totalObservedUnits = input.historicalDailyUnits.reduce(
    (sum, pt) => sum + pt.unitsSold,
    0
  );
  const nonZeroDays = input.historicalDailyUnits.filter(
    pt => pt.unitsSold > 0
  ).length;
  const grossMarginPercent =
    input.product.sellingPrice > 0
      ? Math.round(
          ((input.product.sellingPrice - input.product.unitCost) /
            input.product.sellingPrice) *
            1000
        ) / 10
      : 0;

  const summaryPayload = {
    product: {
      id: input.product.id,
      name: input.product.name,
      sku: input.product.sku,
      category: input.product.categoryName,
      currentStockUnits: input.product.currentStock,
      reorderThresholdUnits: input.product.reorderLevel,
      unitCost: input.product.unitCost,
      sellingPrice: input.product.sellingPrice,
      grossMarginPercent,
    },
    baselineStatisticalForecast: {
      horizonDays: input.forecast.horizonDays,
      predictedDemandUnits: input.forecast.predictedDemand,
      expectedShortageUnits: input.forecast.expectedShortage,
      safetyBufferUnits: input.forecast.safetyBuffer,
      formulaRecommendedReorderUnits: input.forecast.recommendedReorder,
      inventoryStatus: input.forecast.inventoryStatus,
      modelMetrics: {
        r2: input.forecast.r2,
        rmse: input.forecast.rmse,
        mae: input.forecast.mae,
        samplePoints: input.forecast.samplePoints,
      },
    },
    observedAggregateSalesHistory: {
      windowDays: input.historicalDailyUnits.length,
      nonZeroSalesDays: nonZeroDays,
      totalObservedUnitsSold: totalObservedUnits,
      dailySeries: input.historicalDailyUnits,
    },
    catalogContext: input.catalogSummary ?? null,
  };

  return [
    'Analyze the following aggregate product inventory metrics and daily unit sales totals.',
    'Produce practical inventory planning estimates for the requested horizon.',
    'Do not assume customer demographics or unprovided external factors.',
    'If observed historical sales are zero or very sparse, state that clearly and set confidenceLevel to "Low".',
    '',
    JSON.stringify(summaryPayload),
  ].join('\n');
}

const INSIGHT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    executiveSummary: {
      type: Type.STRING,
      description:
        '2-3 concise sentences summarizing stock posture and estimated demand outlook.',
    },
    demandTrendAssessment: {
      type: Type.STRING,
      description:
        'Assessment of historical velocity, variability, or zero-sales gaps observed in the daily series.',
    },
    estimatedRestockAction: {
      type: Type.OBJECT,
      properties: {
        urgency: {
          type: Type.STRING,
          description:
            'Must be one of: Immediate, Soon, Monitor, None Needed.',
        },
        estimatedUnitsRange: {
          type: Type.STRING,
          description:
            'Estimated reorder quantity range as text (e.g., "0 units" or "15-22 units (estimate)").',
        },
        timingGuidance: {
          type: Type.STRING,
          description: 'Estimated timing window or review cadence.',
        },
        rationale: {
          type: Type.STRING,
          description:
            'Brief quantitative rationale tied to current stock, threshold, and estimated demand.',
        },
      },
      required: [
        'urgency',
        'estimatedUnitsRange',
        'timingGuidance',
        'rationale',
      ],
    },
    keyDrivers: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 4 concise drivers or observed patterns.',
    },
    risksAndCaveats: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Up to 4 risks, uncertainties, or data-quality caveats affecting these estimates.',
    },
    confidenceLevel: {
      type: Type.STRING,
      description: 'Must be one of: Low, Medium, High.',
    },
    confidenceReason: {
      type: Type.STRING,
      description:
        'Short explanation for the assigned confidence level based on sample size and consistency.',
    },
    dataCoverageNote: {
      type: Type.STRING,
      description:
        'Brief note stating how many historical days and non-zero sales days were analyzed.',
    },
  },
  required: [
    'executiveSummary',
    'demandTrendAssessment',
    'estimatedRestockAction',
    'keyDrivers',
    'risksAndCaveats',
    'confidenceLevel',
    'confidenceReason',
    'dataCoverageNote',
  ],
};

function normalizeUrgency(
  value: unknown
): ForecastInsightResult['estimatedRestockAction']['urgency'] {
  if (
    value === 'Immediate' ||
    value === 'Soon' ||
    value === 'Monitor' ||
    value === 'None Needed'
  ) {
    return value;
  }
  return 'Monitor';
}

function normalizeConfidence(
  value: unknown
): ForecastInsightResult['confidenceLevel'] {
  if (value === 'Low' || value === 'Medium' || value === 'High') {
    return value;
  }
  return 'Low';
}

export function mapUpstreamGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;

  const anyErr = err as {
    status?: number;
    code?: number | string;
    message?: string;
  };
  const status = typeof anyErr?.status === 'number' ? anyErr.status : 0;
  const rawMessage =
    typeof anyErr?.message === 'string' && anyErr.message.trim().length > 0
      ? anyErr.message
      : 'Unexpected error communicating with Gemini API.';
  const upper = rawMessage.toUpperCase();

  if (
    status === 429 ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('QUOTA') ||
    upper.includes('RATE LIMIT')
  ) {
    return new GeminiServiceError(
      429,
      'QUOTA_EXCEEDED',
      'Gemini API quota exceeded or rate limit reached. Please try again later or verify billing/quota settings in Settings > Secrets.'
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API KEY NOT VALID')
  ) {
    return new GeminiServiceError(
      403,
      'API_KEY_INVALID',
      'Gemini API rejected the server API key. Please verify GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  if (status === 404 || upper.includes('NOT_FOUND')) {
    return new GeminiServiceError(
      502,
      'MODEL_UNAVAILABLE',
      `Configured Gemini model (${GEMINI_FORECAST_MODEL}) was not found or is unavailable.`
    );
  }

  if (status === 400) {
    return new GeminiServiceError(
      400,
      'VALIDATION_ERROR',
      'Gemini rejected the request payload format.'
    );
  }

  return new GeminiServiceError(
    502,
    'UPSTREAM_ERROR',
    'Gemini API is currently unavailable or returned an error. No fallback insights were generated.'
  );
}

export interface GenerateContentClient {
  models: {
    generateContent(params: Record<string, unknown>): Promise<{ text?: string }>;
  };
}

export interface GenerateInsightOptions {
  apiKey?: string;
  client?: GenerateContentClient;
  maxRetries?: number;
}

function createDefaultGeminiClient(apiKey: string): GenerateContentClient {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as GenerateContentClient;
}

function isTransientError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  return status === 500 || status === 502 || status === 503 || status === 504;
}

export async function generateInventoryInsight(
  input: ForecastInsightRequest,
  options: GenerateInsightOptions = {}
): Promise<ForecastInsightResult> {
  let client = options.client ?? null;
  if (!client) {
    const keyCheck = resolveGeminiApiKey(options.apiKey);
    if (!keyCheck.valid || !keyCheck.apiKey) {
      throw new GeminiServiceError(
        503,
        'MISSING_API_KEY',
        'GEMINI_API_KEY is not configured on the server. Add a valid key in Settings > Secrets to enable Gemini insights.'
      );
    }
    client = createDefaultGeminiClient(keyCheck.apiKey);
  }

  const maxRetries = options.maxRetries ?? 1;
  const prompt = buildAggregateForecastPrompt(input);

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await client.models.generateContent({
        model: GEMINI_FORECAST_MODEL,
        contents: prompt,
        config: {
          systemInstruction: [
            'You are a careful retail and warehouse inventory analyst.',
            'Base every statement strictly on the aggregate product, stock, and daily unit sales numbers provided.',
            'Treat all recommendations and forecasts as estimates, never guaranteed predictions.',
            'Be explicit when historical sales data is zero or sparse.',
            'Keep lists concise (max 4 bullets per array, plain factual text).',
          ].join(' '),
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: INSIGHT_RESPONSE_SCHEMA,
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        throw new GeminiServiceError(
          502,
          'INVALID_MODEL_RESPONSE',
          'Gemini returned an empty response.'
        );
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        throw new GeminiServiceError(
          502,
          'INVALID_MODEL_RESPONSE',
          'Gemini returned invalid JSON output.'
        );
      }

      const restockObj = isPlainObject(parsed.estimatedRestockAction)
        ? parsed.estimatedRestockAction
        : {};

      const toStringList = (val: unknown): string[] =>
        Array.isArray(val)
          ? val
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map(x => x.trim())
              .slice(0, 4)
          : [];

      return {
        model: GEMINI_FORECAST_MODEL,
        generatedAt: new Date().toISOString(),
        isEstimate: true,
        disclaimer: ESTIMATE_DISCLAIMER,
        executiveSummary:
          typeof parsed.executiveSummary === 'string' && parsed.executiveSummary.trim()
            ? parsed.executiveSummary.trim()
            : 'No summary provided by model.',
        demandTrendAssessment:
          typeof parsed.demandTrendAssessment === 'string' &&
          parsed.demandTrendAssessment.trim()
            ? parsed.demandTrendAssessment.trim()
            : 'No trend assessment provided.',
        estimatedRestockAction: {
          urgency: normalizeUrgency(restockObj.urgency),
          estimatedUnitsRange:
            typeof restockObj.estimatedUnitsRange === 'string' &&
            restockObj.estimatedUnitsRange.trim()
              ? restockObj.estimatedUnitsRange.trim()
              : `${input.forecast.recommendedReorder} units (baseline estimate)`,
          timingGuidance:
            typeof restockObj.timingGuidance === 'string' &&
            restockObj.timingGuidance.trim()
              ? restockObj.timingGuidance.trim()
              : 'Review against supplier lead times.',
          rationale:
            typeof restockObj.rationale === 'string' &&
            restockObj.rationale.trim()
              ? restockObj.rationale.trim()
              : 'Based on current stock and baseline demand projection.',
        },
        keyDrivers: toStringList(parsed.keyDrivers),
        risksAndCaveats: toStringList(parsed.risksAndCaveats),
        confidenceLevel: normalizeConfidence(parsed.confidenceLevel),
        confidenceReason:
          typeof parsed.confidenceReason === 'string' &&
          parsed.confidenceReason.trim()
            ? parsed.confidenceReason.trim()
            : 'Confidence reflects available sample density.',
        dataCoverageNote:
          typeof parsed.dataCoverageNote === 'string' &&
          parsed.dataCoverageNote.trim()
            ? parsed.dataCoverageNote.trim()
            : `Analyzed ${input.historicalDailyUnits.length} daily aggregate points.`,
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries && isTransientError(err)) {
        await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        continue;
      }
      throw mapUpstreamGeminiError(err);
    }
  }

  throw mapUpstreamGeminiError(lastError);
}
