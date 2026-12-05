export type ForecastHorizonDays = 7 | 14 | 30;

export type InventoryStatus =
  | 'Healthy Stock'
  | 'Forecast Shortage'
  | 'Critical Risk';

export interface HistoricalDailyUnitPoint {
  date: string;
  unitsSold: number;
}

export interface ForecastInsightProductSummary {
  id: number;
  name: string;
  sku: string;
  categoryName: string;
  currentStock: number;
  reorderLevel: number;
  unitCost: number;
  sellingPrice: number;
}

export interface ForecastInsightMetricsSummary {
  horizonDays: ForecastHorizonDays;
  predictedDemand: number;
  expectedShortage: number;
  safetyBuffer: number;
  recommendedReorder: number;
  inventoryStatus: InventoryStatus;
  r2: number;
  rmse: number;
  mae: number;
  samplePoints: number;
}

export interface CatalogAggregateSummary {
  totalProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface ForecastInsightRequest {
  product: ForecastInsightProductSummary;
  forecast: ForecastInsightMetricsSummary;
  historicalDailyUnits: HistoricalDailyUnitPoint[];
  catalogSummary?: CatalogAggregateSummary;
}

export interface ForecastInsightResult {
  model: string;
  generatedAt: string;
  isEstimate: true;
  disclaimer: string;
  executiveSummary: string;
  demandTrendAssessment: string;
  estimatedRestockAction: {
    urgency: 'Immediate' | 'Soon' | 'Monitor' | 'None Needed';
    estimatedUnitsRange: string;
    timingGuidance: string;
    rationale: string;
  };
  keyDrivers: string[];
  risksAndCaveats: string[];
  confidenceLevel: 'Low' | 'Medium' | 'High';
  confidenceReason: string;
  dataCoverageNote: string;
}

export interface ForecastInsightErrorResponse {
  error: string;
  code:
    | 'UNAUTHORIZED'
    | 'INVALID_TOKEN'
    | 'TOKEN_EXPIRED'
    | 'AUTH_NOT_CONFIGURED'
    | 'AUTH_UNAVAILABLE'
    | 'MISSING_API_KEY'
    | 'API_KEY_INVALID'
    | 'QUOTA_EXCEEDED'
    | 'RATE_LIMITED'
    | 'VALIDATION_ERROR'
    | 'MODEL_UNAVAILABLE'
    | 'INVALID_MODEL_RESPONSE'
    | 'UPSTREAM_ERROR'
    | 'NOT_FOUND';
  retryAfterSeconds?: number;
}
