const CANCELLED_OAUTH_PATTERN = /access_denied|cancel|denied/i;

function readOAuthParams(rawSegment: string | undefined, prefix: string): URLSearchParams | null {
  if (!rawSegment) return null;
  const trimmed = rawSegment.startsWith(prefix) ? rawSegment.slice(prefix.length) : rawSegment;
  if (!trimmed) return null;
  const queryPart = trimmed.includes('?') ? trimmed.slice(trimmed.indexOf('?') + 1) : trimmed;
  if (!queryPart.includes('=')) return null;
  return new URLSearchParams(queryPart);
}

function formatOAuthErrorMessage(errorCode: string | null, errorDescription: string | null): string | null {
  if (!errorCode && !errorDescription) {
    return null;
  }

  const normalizedCode = (errorCode || '').trim();
  const normalizedDesc = (errorDescription || '')
    .replace(/\+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    CANCELLED_OAUTH_PATTERN.test(normalizedCode) ||
    CANCELLED_OAUTH_PATTERN.test(normalizedDesc)
  ) {
    return 'Google sign-in was canceled or access was denied.';
  }

  const rawText = normalizedDesc || normalizedCode || 'Google sign-in failed.';
  return rawText.length > 240 ? `${rawText.slice(0, 237)}...` : rawText;
}

export function extractOAuthCallbackError(loc?: { search?: string; hash?: string }): string | null {
  if (!loc) return null;

  const sources = [
    readOAuthParams(loc.search, '?'),
    readOAuthParams(loc.hash, '#'),
  ];

  for (const params of sources) {
    if (!params) continue;
    const errorCode = params.get('error') || params.get('error_code');
    const errorDescription = params.get('error_description');
    const formatted = formatOAuthErrorMessage(errorCode, errorDescription);
    if (formatted) {
      return formatted;
    }
  }

  return null;
}

function stripOAuthErrorKeys(params: URLSearchParams): boolean {
  let modified = false;
  for (const key of ['error', 'error_code', 'error_description']) {
    if (params.has(key)) {
      params.delete(key);
      modified = true;
    }
  }
  return modified;
}

export function consumeOAuthCallbackErrorFromWindow(): string | null {
  if (typeof window === 'undefined' || !window.location) {
    return null;
  }

  const message = extractOAuthCallbackError({
    search: window.location.search,
    hash: window.location.hash,
  });

  if (!message) {
    return null;
  }

  try {
    const url = new URL(window.location.href);
    const searchParams = new URLSearchParams(url.search);
    const searchChanged = stripOAuthErrorKeys(searchParams);

    let nextHash = url.hash;
    const hashParams = readOAuthParams(url.hash, '#');
    if (hashParams && stripOAuthErrorKeys(hashParams)) {
      const remaining = hashParams.toString();
      nextHash = remaining ? `#${remaining}` : '';
    }

    if (searchChanged || nextHash !== url.hash) {
      const nextSearch = searchParams.toString();
      const cleanedPath = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${nextHash}`;
      window.history.replaceState(window.history.state, '', cleanedPath);
    }
  } catch {
    // Ignore history cleanup failures in restricted environments
  }

  return message;
}
