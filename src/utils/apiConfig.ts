const KEY_LIKE_PREFIXES = [
  'sb_publishable_',
  'sb_secret_',
  'aiza',
  'sk-',
  'ghp_',
  'bearer ',
];

function looksLikeSecretOrKey(value: string): boolean {
  const lower = value.trim().toLowerCase();
  return KEY_LIKE_PREFIXES.some(prefix => lower.startsWith(prefix));
}

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1';
}

export interface ApiBaseResolution {
  baseUrl: string;
  usedFallback: boolean;
  warning?: string;
}

/**
 * Resolves the optional VITE_API_URL for API calls.
 * Defaults to '' (same-origin Express routes served by server.ts).
 * Rejects publishable keys, non-HTTP(S) schemes, credentials in URLs,
 * and remote-browser loopback misconfigurations.
 */
export function resolveApiBaseUrlWithDetails(
  rawUrl: string | undefined,
  currentHostname?: string
): ApiBaseResolution {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { baseUrl: '', usedFallback: false };
  }

  if (looksLikeSecretOrKey(trimmed)) {
    return {
      baseUrl: '',
      usedFallback: true,
      warning:
        'Ignored invalid VITE_API_URL value (looks like an API key rather than a URL); using same-origin /api routes.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      baseUrl: '',
      usedFallback: true,
      warning:
        'Ignored malformed VITE_API_URL value; using same-origin /api routes.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      baseUrl: '',
      usedFallback: true,
      warning:
        'Ignored unsupported VITE_API_URL protocol; using same-origin /api routes.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      baseUrl: '',
      usedFallback: true,
      warning:
        'Ignored VITE_API_URL containing embedded credentials; using same-origin /api routes.',
    };
  }

  const hostContext =
    currentHostname ??
    (typeof window !== 'undefined' ? window.location.hostname : undefined);
  if (
    hostContext &&
    !isLoopbackHostname(hostContext) &&
    isLoopbackHostname(parsed.hostname)
  ) {
    return {
      baseUrl: '',
      usedFallback: true,
      warning:
        'Ignored loopback VITE_API_URL from non-local browser host; using same-origin /api routes.',
    };
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return {
    baseUrl: `${parsed.origin}${normalizedPath}`,
    usedFallback: false,
  };
}

export function resolveApiBaseUrl(
  rawUrl?: string,
  currentHostname?: string
): string {
  const result = resolveApiBaseUrlWithDetails(rawUrl, currentHostname);
  if (result.warning && typeof console !== 'undefined') {
    console.warn(result.warning);
  }
  return result.baseUrl;
}

export function buildApiUrl(
  path: string,
  rawUrl?: string,
  currentHostname?: string
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = resolveApiBaseUrl(rawUrl, currentHostname);
  return `${base}${normalizedPath}`;
}

export function validateSupabaseClientConfig(
  rawUrl: string | undefined,
  rawKey: string | undefined
): {
  valid: boolean;
  url: string;
  anonKey: string;
  error?: string;
} {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const anonKey = typeof rawKey === 'string' ? rawKey.trim() : '';

  if (!url) {
    return {
      valid: false,
      url: '',
      anonKey: '',
      error: 'VITE_SUPABASE_URL is not configured.',
    };
  }

  if (looksLikeSecretOrKey(url)) {
    return {
      valid: false,
      url: '',
      anonKey: '',
      error: 'VITE_SUPABASE_URL must be an HTTPS URL, not an API key.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return {
      valid: false,
      url: '',
      anonKey: '',
      error: 'VITE_SUPABASE_URL is not a valid URL.',
    };
  }

  if (
    parsed.protocol !== 'https:' &&
    !(parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname))
  ) {
    return {
      valid: false,
      url: '',
      anonKey: '',
      error: 'VITE_SUPABASE_URL must use HTTPS.',
    };
  }

  if (!anonKey) {
    return {
      valid: false,
      url: '',
      anonKey: '',
      error: 'VITE_SUPABASE_ANON_KEY is not configured.',
    };
  }

  if (/^https?:\/\//i.test(anonKey)) {
    return {
      valid: false,
      url: '',
      anonKey: '',
      error: 'VITE_SUPABASE_ANON_KEY must be a Supabase key, not a URL.',
    };
  }

  return {
    valid: true,
    url: parsed.origin,
    anonKey,
  };
}
