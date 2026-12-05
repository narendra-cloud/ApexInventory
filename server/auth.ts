import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import {
  resolveSupabaseAuthConfig,
  type ResolvedSupabaseAuthConfig,
} from './config.ts';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  authSource: 'supabase-auth' | 'supabase-jwt';
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedUser;
  accessToken?: string;
}

export class AuthVerificationError extends Error {
  public readonly status: number;
  public readonly code:
    | 'UNAUTHORIZED'
    | 'INVALID_TOKEN'
    | 'TOKEN_EXPIRED'
    | 'AUTH_NOT_CONFIGURED'
    | 'AUTH_UNAVAILABLE';

  constructor(
    status: number,
    code: AuthVerificationError['code'],
    message: string
  ) {
    super(message);
    this.name = 'AuthVerificationError';
    this.status = status;
    this.code = code;
  }
}

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
  typ?: unknown;
}

interface JwtPayload {
  sub?: unknown;
  exp?: unknown;
  nbf?: unknown;
  iss?: unknown;
  aud?: unknown;
  email?: unknown;
  app_metadata?: unknown;
  user_metadata?: unknown;
}

interface SupabaseAuthUserResponse {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  banned_until?: string | null;
  deleted_at?: string | null;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

function decodeBase64UrlJson<T>(segment: string, label: string): T {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      `Malformed JWT ${label}.`
    );
  }
}

function constantTimeBase64UrlEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyHs256Signature(
  signingInput: string,
  signatureB64Url: string,
  secret: string
): boolean {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64url');
  return constantTimeBase64UrlEqual(expected, signatureB64Url);
}

function validateJwtStructureAndClaims(
  token: string,
  expectedIssuerOrigin: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): {
  header: JwtHeader;
  payload: JwtPayload;
  signingInput: string;
  signature: string;
} {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(p => !p)) {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      'Authentication token is not a valid JWT.'
    );
  }

  const header = decodeBase64UrlJson<JwtHeader>(parts[0], 'header');
  if (
    typeof header !== 'object' ||
    header === null ||
    typeof header.alg !== 'string' ||
    !header.alg ||
    header.alg.toLowerCase() === 'none'
  ) {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      'Unsupported or unsigned JWT algorithm.'
    );
  }

  const payload = decodeBase64UrlJson<JwtPayload>(parts[1], 'payload');
  if (typeof payload !== 'object' || payload === null) {
    throw new AuthVerificationError(401, 'INVALID_TOKEN', 'Invalid JWT payload.');
  }

  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      'Token is missing a subject identifier.'
    );
  }

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      'Token is missing an expiration claim.'
    );
  }

  if (payload.exp <= nowSeconds) {
    throw new AuthVerificationError(
      401,
      'TOKEN_EXPIRED',
      'Your session has expired. Please sign in again.'
    );
  }

  if (
    typeof payload.nbf === 'number' &&
    Number.isFinite(payload.nbf) &&
    payload.nbf > nowSeconds + 30
  ) {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      'Token is not valid yet.'
    );
  }

  const expectedIssuer = `${expectedIssuerOrigin}/auth/v1`;
  if (payload.iss !== expectedIssuer) {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      'Token issuer does not match the configured Supabase Auth service.'
    );
  }

  const audValid =
    payload.aud === 'authenticated' ||
    (Array.isArray(payload.aud) && payload.aud.includes('authenticated'));
  if (!audValid) {
    throw new AuthVerificationError(
      401,
      'INVALID_TOKEN',
      'Token audience is not authorized.'
    );
  }

  return {
    header,
    payload,
    signingInput: `${parts[0]}.${parts[1]}`,
    signature: parts[2],
  };
}

export interface AuthMiddlewareOptions {
  config?: ResolvedSupabaseAuthConfig;
  fetchImpl?: typeof fetch;
  nowSeconds?: () => number;
}

export async function verifySupabaseBearerToken(
  authHeader: string | undefined,
  options: AuthMiddlewareOptions = {}
): Promise<AuthenticatedUser> {
  const config = options.config ?? resolveSupabaseAuthConfig(process.env);
  if (!config.configured || !config.supabaseOrigin) {
    throw new AuthVerificationError(
      503,
      'AUTH_NOT_CONFIGURED',
      config.errorReason ||
        'Server authentication is not configured. Protected endpoints are disabled.'
    );
  }

  if (typeof authHeader !== 'string' || !authHeader.trim()) {
    throw new AuthVerificationError(
      401,
      'UNAUTHORIZED',
      'Authentication required. Provide a valid Bearer token.'
    );
  }

  const match = authHeader.trim().match(/^Bearer\s+(\S+)$/i);
  if (!match || !match[1]) {
    throw new AuthVerificationError(
      401,
      'UNAUTHORIZED',
      'Authorization header must use Bearer token format.'
    );
  }

  const token = match[1];
  const nowSec = options.nowSeconds ? options.nowSeconds() : Math.floor(Date.now() / 1000);
  const { header, payload, signingInput, signature } =
    validateJwtStructureAndClaims(token, config.supabaseOrigin, nowSec);

  // If HS256 secret is configured and token uses HS256, verify HMAC cryptographically
  let cryptographicallyVerifiedLocally = false;
  if (header.alg === 'HS256' && config.jwtSecret) {
    if (!verifyHs256Signature(signingInput, signature, config.jwtSecret)) {
      throw new AuthVerificationError(
        401,
        'INVALID_TOKEN',
        'Invalid authentication token signature.'
      );
    }
    cryptographicallyVerifiedLocally = true;
  }

  // Always verify against Supabase Auth /auth/v1/user when API key is configured
  // (verifies signature for ES256/RS256/HS256 AND checks revocation/logout status).
  if (config.supabaseApiKey) {
    const fetchFn = options.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    let res: globalThis.Response;
    try {
      res = await fetchFn(`${config.supabaseOrigin}/auth/v1/user`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: config.supabaseApiKey,
        },
        signal: controller.signal,
      });
    } catch {
      throw new AuthVerificationError(
        503,
        'AUTH_UNAVAILABLE',
        'Could not reach Supabase Auth service to verify your session.'
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (res.status === 401 || res.status === 403) {
      throw new AuthVerificationError(
        401,
        'INVALID_TOKEN',
        'Session token is invalid, expired, or has been signed out.'
      );
    }

    if (!res.ok) {
      throw new AuthVerificationError(
        503,
        'AUTH_UNAVAILABLE',
        `Supabase Auth verification failed (HTTP ${res.status}).`
      );
    }

    let userData: SupabaseAuthUserResponse;
    try {
      userData = (await res.json()) as SupabaseAuthUserResponse;
    } catch {
      throw new AuthVerificationError(
        503,
        'AUTH_UNAVAILABLE',
        'Invalid response received from authentication service.'
      );
    }

    if (!userData?.id || userData.id !== payload.sub) {
      throw new AuthVerificationError(
        401,
        'INVALID_TOKEN',
        'Token subject mismatch.'
      );
    }

    if (userData.deleted_at) {
      throw new AuthVerificationError(
        401,
        'UNAUTHORIZED',
        'This user account has been deactivated.'
      );
    }

    if (userData.banned_until) {
      const bannedUntilMs = Date.parse(userData.banned_until);
      if (Number.isFinite(bannedUntilMs) && bannedUntilMs > nowSec * 1000) {
        throw new AuthVerificationError(
          401,
          'UNAUTHORIZED',
          'This user account is currently suspended.'
        );
      }
    }

    const email = typeof userData.email === 'string' ? userData.email : '';
    const displayMeta =
      typeof userData.user_metadata === 'object' && userData.user_metadata !== null
        ? userData.user_metadata
        : {};
    const displayName =
      typeof displayMeta.full_name === 'string' && displayMeta.full_name.trim()
        ? displayMeta.full_name.trim()
        : typeof displayMeta.name === 'string' && displayMeta.name.trim()
          ? displayMeta.name.trim()
          : email.split('@')[0] || 'Authenticated User';

    return {
      id: userData.id,
      email,
      name: displayName,
      authSource: 'supabase-auth',
    };
  }

  // Fallback only if SUPABASE_JWT_SECRET verified HS256 locally and no API key is configured
  if (!cryptographicallyVerifiedLocally) {
    throw new AuthVerificationError(
      503,
      'AUTH_NOT_CONFIGURED',
      'Server lacks Supabase Auth verification credentials for this token algorithm.'
    );
  }

  const email = typeof payload.email === 'string' ? payload.email : '';
  const displayMeta =
    typeof payload.user_metadata === 'object' && payload.user_metadata !== null
      ? (payload.user_metadata as Record<string, unknown>)
      : {};
  const displayName =
    typeof displayMeta.full_name === 'string' && displayMeta.full_name.trim()
      ? displayMeta.full_name.trim()
      : typeof displayMeta.name === 'string' && displayMeta.name.trim()
        ? displayMeta.name.trim()
        : email.split('@')[0] || 'Authenticated User';

  return {
    id: String(payload.sub),
    email,
    name: displayName,
    authSource: 'supabase-jwt',
  };
}

export function createRequireAuthMiddleware(options: AuthMiddlewareOptions = {}) {
  return async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const verified = await verifySupabaseBearerToken(
        req.headers.authorization,
        options
      );
      const tokenMatch = req.headers.authorization?.trim().match(/^Bearer\s+(\S+)$/i);
      req.auth = verified;
      req.accessToken = tokenMatch?.[1];
      next();
    } catch (err) {
      if (err instanceof AuthVerificationError) {
        res.status(err.status).json({
          code: err.code,
          error: err.message,
        });
        return;
      }
      res.status(503).json({
        code: 'AUTH_UNAVAILABLE',
        error: 'Authentication verification failed.',
      });
    }
  };
}
