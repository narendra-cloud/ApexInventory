import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  createRequireAuthMiddleware,
  type AuthenticatedRequest,
  type AuthMiddlewareOptions,
} from './auth.ts';
import {
  resolveGeminiApiKey,
  resolveSupabaseAuthConfig,
} from './config.ts';
import {
  GeminiServiceError,
  generateInventoryInsight,
  validateForecastInsightRequest,
  type GenerateInsightOptions,
} from './geminiForecast.ts';
import {
  executeSupabaseRpcSale,
  SaleValidationError,
  type SalesExecutor,
} from './sales.ts';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxTrackedKeys?: number;
}

export function createInMemoryRateLimiter(options: RateLimiterOptions) {
  const hits = new Map<string, number[]>();
  const maxTrackedKeys = options.maxTrackedKeys ?? 5000;

  return function checkRateLimit(key: string, now = Date.now()): {
    allowed: boolean;
    retryAfterSeconds?: number;
  } {
    const windowStart = now - options.windowMs;
    const existing = hits.get(key) ?? [];
    const recent = existing.filter(ts => ts > windowStart);

    if (recent.length >= options.maxRequests) {
      const oldestInWindow = recent[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldestInWindow + options.windowMs - now) / 1000)
      );
      hits.set(key, recent);
      return { allowed: false, retryAfterSeconds };
    }

    if (!hits.has(key) && hits.size >= maxTrackedKeys) {
      const firstKey = hits.keys().next().value;
      if (firstKey !== undefined) {
        hits.delete(firstKey);
      }
    }

    recent.push(now);
    hits.set(key, recent);
    return { allowed: true };
  };
}

export interface CreateApiAppOptions {
  rateLimitWindowMs?: number;
  rateLimitMaxRequests?: number;
  insightGenerator?: typeof generateInventoryInsight;
  insightOptions?: GenerateInsightOptions;
  authOptions?: AuthMiddlewareOptions;
  salesExecutor?: SalesExecutor;
}

export function createApiApp(options: CreateApiAppOptions = {}) {
  const app = express();
  const checkRateLimit = createInMemoryRateLimiter({
    windowMs: options.rateLimitWindowMs ?? 60_000,
    maxRequests: options.rateLimitMaxRequests ?? 15,
  });
  const generateInsight = options.insightGenerator ?? generateInventoryInsight;
  const requireAuth = createRequireAuthMiddleware(options.authOptions);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', express.json({ limit: '32kb' }));

  app.use(
    '/api',
    (
      err: Error & { type?: string; status?: number },
      _req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
        res.status(err.type === 'entity.too.large' ? 413 : 400).json({
          code: 'VALIDATION_ERROR',
          error:
            err.type === 'entity.too.large'
              ? 'Request payload exceeds the 32KB limit.'
              : 'Malformed JSON request body.',
        });
        return;
      }
      next(err);
    }
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    const authConfig =
      options.authOptions?.config ?? resolveSupabaseAuthConfig(process.env);
    const geminiConfig = resolveGeminiApiKey(options.insightOptions?.apiKey);
    res.json({
      ok: true,
      authConfigured: authConfig.configured,
      geminiConfigured: geminiConfig.valid,
    });
  });

  app.get(
    '/api/auth/me',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.auth) {
        res.status(401).json({
          code: 'UNAUTHORIZED',
          error: 'Authentication required.',
        });
        return;
      }
      res.json({
        authenticated: true,
        user: {
          id: req.auth.id,
          email: req.auth.email,
          name: req.auth.name,
        },
      });
    }
  );

  app.post(
    '/api/sales',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.auth || !req.accessToken) {
        res.status(401).json({
          code: 'UNAUTHORIZED',
          error: 'Authentication required.',
        });
        return;
      }

      try {
        const executor: SalesExecutor =
          options.salesExecutor ??
          (args =>
            executeSupabaseRpcSale({
              ...args,
              config: options.authOptions?.config,
              fetchImpl: options.authOptions?.fetchImpl,
            }));

        const result = await executor({
          rawBody: req.body,
          actor: req.auth,
          userToken: req.accessToken,
        });

        res.status(result.idempotentReplay ? 200 : 201).json(result);
      } catch (err) {
        if (err instanceof SaleValidationError) {
          res.status(err.status).json({
            code: err.code,
            error: err.message,
          });
          return;
        }
        res.status(500).json({
          code: 'UPSTREAM_ERROR',
          error: 'Unexpected server error while processing sale.',
        });
      }
    }
  );

  app.post(
    '/api/forecast/insights',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const rateKey =
        req.auth?.id || req.ip || req.socket.remoteAddress || 'unknown';
      const rateStatus = checkRateLimit(rateKey);
      if (!rateStatus.allowed) {
        if (rateStatus.retryAfterSeconds) {
          res.setHeader('Retry-After', String(rateStatus.retryAfterSeconds));
        }
        res.status(429).json({
          code: 'RATE_LIMITED',
          error: 'Too many AI insight requests. Please wait a moment and try again.',
          retryAfterSeconds: rateStatus.retryAfterSeconds,
        });
        return;
      }

      try {
        const validated = validateForecastInsightRequest(req.body);
        const result = await generateInsight(validated, options.insightOptions);
        res.json(result);
      } catch (err) {
        if (err instanceof GeminiServiceError) {
          res.status(err.status).json({
            code: err.code,
            error: err.message,
            ...(err.retryAfterSeconds
              ? { retryAfterSeconds: err.retryAfterSeconds }
              : {}),
          });
          return;
        }

        console.error('Unhandled error in /api/forecast/insights');
        res.status(500).json({
          code: 'UPSTREAM_ERROR',
          error: 'Unexpected server error while generating forecast insights.',
        });
      }
    }
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      code: 'NOT_FOUND',
      error: 'API route not found.',
    });
  });

  return app;
}
