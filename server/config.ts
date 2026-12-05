const WEAK_PLACEHOLDER_PATTERNS = [
  'smart-inventory-secret-dev-2026',
  'smart-inventory-jwt-secret-dev-2026',
  'changeme',
  'change-me',
  'your_api_key',
  'your-api-key',
  'placeholder',
  'rootpassword',
  'inventory_pass',
  'admin123',
  'staff123',
  'test-secret',
  'dev-secret',
];

export function isWeakOrPlaceholderSecret(
  value: string | undefined,
  minLength = 16
): boolean {
  if (typeof value !== 'string') return true;
  const trimmed = value.trim();
  if (trimmed.length < minLength) return true;
  const lower = trimmed.toLowerCase();
  return WEAK_PLACEHOLDER_PATTERNS.some(pattern => lower.includes(pattern));
}

export function isValidSupabaseOrigin(
  rawUrl: string | undefined,
  allowHttpLoopback = false
): { valid: boolean; origin?: string; reason?: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, reason: 'SUPABASE_URL is missing.' };
  }
  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('sb_publishable_') ||
    lower.startsWith('sb_secret_') ||
    lower.startsWith('aiza')
  ) {
    return {
      valid: false,
      reason: 'SUPABASE_URL appears to be an API key rather than an HTTPS URL.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'SUPABASE_URL is malformed.' };
  }

  const isLoopback =
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === 'localhost' ||
    parsed.hostname === '::1';

  if (parsed.protocol !== 'https:' && !(allowHttpLoopback && isLoopback && parsed.protocol === 'http:')) {
    return {
      valid: false,
      reason: 'SUPABASE_URL must use the HTTPS protocol.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: 'SUPABASE_URL must not contain embedded credentials.',
    };
  }

  return { valid: true, origin: parsed.origin };
}

export interface ResolvedSupabaseAuthConfig {
  configured: boolean;
  supabaseOrigin?: string;
  supabaseApiKey?: string;
  jwtSecret?: string;
  errorReason?: string;
}

export function resolveSupabaseAuthConfig(
  env: Record<string, string | undefined> = process.env,
  options: { allowHttpLoopback?: boolean } = {}
): ResolvedSupabaseAuthConfig {
  const rawUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const urlCheck = isValidSupabaseOrigin(rawUrl, options.allowHttpLoopback);
  if (!urlCheck.valid || !urlCheck.origin) {
    return {
      configured: false,
      errorReason: urlCheck.reason || 'Supabase Auth URL is not configured.',
    };
  }

  const apiKey = (
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const rawJwtSecret = env.SUPABASE_JWT_SECRET?.trim();
  let jwtSecret: string | undefined;
  if (rawJwtSecret) {
    if (isWeakOrPlaceholderSecret(rawJwtSecret, 32)) {
      return {
        configured: false,
        errorReason:
          'SUPABASE_JWT_SECRET is weak or uses a placeholder value.',
      };
    }
    jwtSecret = rawJwtSecret;
  }

  if ((!apiKey || /^https?:\/\//i.test(apiKey)) && !jwtSecret) {
    return {
      configured: false,
      errorReason:
        'Supabase Auth verification key (SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY or SUPABASE_JWT_SECRET) is missing or invalid.',
    };
  }

  return {
    configured: true,
    supabaseOrigin: urlCheck.origin,
    supabaseApiKey: apiKey || undefined,
    jwtSecret,
  };
}

export function resolveGeminiApiKey(
  explicitKey?: string,
  env: Record<string, string | undefined> = process.env
): { valid: boolean; apiKey?: string; reason?: string } {
  const candidate = (explicitKey ?? env.GEMINI_API_KEY ?? '').trim();
  if (!candidate) {
    return {
      valid: false,
      reason: 'GEMINI_API_KEY is not configured on the server.',
    };
  }
  if (isWeakOrPlaceholderSecret(candidate, 16)) {
    return {
      valid: false,
      reason: 'GEMINI_API_KEY appears to be a weak or placeholder value.',
    };
  }
  return { valid: true, apiKey: candidate };
}

