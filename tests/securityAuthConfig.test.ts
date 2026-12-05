import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApiApp } from '../server/app.ts';
import {
  AuthVerificationError,
  verifySupabaseBearerToken,
} from '../server/auth.ts';
import {
  isWeakOrPlaceholderSecret,
  resolveSupabaseAuthConfig,
} from '../server/config.ts';
import {
  buildApiUrl,
  resolveApiBaseUrlWithDetails,
  validateSupabaseClientConfig,
} from '../src/utils/apiConfig.ts';
import {
  buildViteServerOptions,
  NO_HMR_VITE_CLIENT_SHIM,
  shouldDisableViteHmr,
} from '../server/viteHmr.ts';
import { extractOAuthCallbackError } from '../src/utils/oauthCallback.ts';
import {
  performSupabaseRegistration,
  validateRegistrationInput,
} from '../src/utils/authValidation.ts';

const TEST_SUPABASE_ORIGIN = 'https://auth-test.supabase.co';
const TEST_JWT_SECRET = 'unit-test-hmac-secret-at-least-32-characters-long';

function makeHs256Jwt(
  payload: Record<string, unknown>,
  secret = TEST_JWT_SECRET,
  headerOverrides: Record<string, unknown> = {}
): string {
  const headerB64 = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT', ...headerOverrides })
  ).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${sig}`;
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

describe('Server authentication enforcement & fail-closed behavior', () => {
  it('rejects unauthenticated requests to /api/forecast/insights, /api/sales, and /api/auth/me', async () => {
    let geminiCalled = false;
    const app = createApiApp({
      authOptions: {
        config: resolveSupabaseAuthConfig({
          SUPABASE_URL: TEST_SUPABASE_ORIGIN,
          SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
        }),
      },
      insightGenerator: async () => {
        geminiCalled = true;
        throw new Error('Should not be reached');
      },
    });

    await withServer(app, async baseUrl => {
      const insightRes = await fetch(`${baseUrl}/api/forecast/insights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(insightRes.status, 401);
      const insightBody = (await insightRes.json()) as { code: string };
      assert.equal(insightBody.code, 'UNAUTHORIZED');
      assert.equal(geminiCalled, false);

      const salesRes = await fetch(`${baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(salesRes.status, 401);

      const meRes = await fetch(`${baseUrl}/api/auth/me`);
      assert.equal(meRes.status, 401);
    });
  });

  it('rejects forged, unsigned (alg=none), expired, wrong-issuer, and wrong-audience tokens', async () => {
    const config = resolveSupabaseAuthConfig({
      SUPABASE_URL: TEST_SUPABASE_ORIGIN,
      SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
    });
    const now = Math.floor(Date.now() / 1000);

    // 1. Unsigned alg=none token
    const noneToken = makeHs256Jwt(
      {
        sub: 'u1',
        aud: 'authenticated',
        iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
        exp: now + 3600,
      },
      TEST_JWT_SECRET,
      { alg: 'none' }
    );
    await assert.rejects(
      () => verifySupabaseBearerToken(`Bearer ${noneToken}`, { config }),
      (e: unknown) => e instanceof AuthVerificationError && e.status === 401
    );

    // 2. Wrong signature
    const forgedToken = makeHs256Jwt(
      {
        sub: 'u1',
        aud: 'authenticated',
        iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
        exp: now + 3600,
      },
      'wrong-secret-key-that-should-fail-verification-32-chars'
    );
    await assert.rejects(
      () => verifySupabaseBearerToken(`Bearer ${forgedToken}`, { config }),
      (e: unknown) => e instanceof AuthVerificationError && e.status === 401
    );

    // 3. Expired token
    const expiredToken = makeHs256Jwt({
      sub: 'u1',
      aud: 'authenticated',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      exp: now - 60,
    });
    await assert.rejects(
      () => verifySupabaseBearerToken(`Bearer ${expiredToken}`, { config }),
      (e: unknown) =>
        e instanceof AuthVerificationError &&
        e.status === 401 &&
        e.code === 'TOKEN_EXPIRED'
    );

    // 4. Wrong issuer
    const wrongIssToken = makeHs256Jwt({
      sub: 'u1',
      aud: 'authenticated',
      iss: 'https://other-project.supabase.co/auth/v1',
      exp: now + 3600,
    });
    await assert.rejects(
      () => verifySupabaseBearerToken(`Bearer ${wrongIssToken}`, { config }),
      (e: unknown) => e instanceof AuthVerificationError && e.status === 401
    );

    // 5. Wrong audience
    const wrongAudToken = makeHs256Jwt({
      sub: 'u1',
      aud: 'anon',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      exp: now + 3600,
    });
    await assert.rejects(
      () => verifySupabaseBearerToken(`Bearer ${wrongAudToken}`, { config }),
      (e: unknown) => e instanceof AuthVerificationError && e.status === 401
    );
  });

  it('verifies valid sessions via Supabase Auth /auth/v1/user cleanly without role lookup or Role-not-configured dead ends', async () => {
    const config = resolveSupabaseAuthConfig({
      SUPABASE_URL: TEST_SUPABASE_ORIGIN,
      SUPABASE_ANON_KEY: 'sb_publishable_test_key_value',
    });
    const now = Math.floor(Date.now() / 1000);
    const token = makeHs256Jwt({
      sub: 'user-verified-99',
      aud: 'authenticated',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      exp: now + 3600,
    });

    const verifiedUser = await verifySupabaseBearerToken(`Bearer ${token}`, {
      config,
      fetchImpl: async input => {
        const url = String(input);
        if (url.endsWith('/auth/v1/user')) {
          return new Response(
            JSON.stringify({
              id: 'user-verified-99',
              email: 'operator@company.example',
              email_confirmed_at: '2026-01-01T00:00:00Z',
              user_metadata: { full_name: 'Verified Operator' },
              app_metadata: { provider: 'email' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });

    assert.equal(verifiedUser.id, 'user-verified-99');
    assert.equal(verifiedUser.email, 'operator@company.example');
    assert.equal(verifiedUser.name, 'Verified Operator');
    assert.equal(verifiedUser.authSource, 'supabase-auth');
    assert.equal('role' in verifiedUser, false);
    assert.equal('roleLabel' in verifiedUser, false);
  });

  it('fails closed (503 AUTH_NOT_CONFIGURED) when server auth configuration is missing or invalid', async () => {
    const badAuthApp = createApiApp({
      authOptions: {
        config: resolveSupabaseAuthConfig({
          SUPABASE_URL: 'sb_publishable_not_a_url',
        }),
      },
    });

    await withServer(badAuthApp, async baseUrl => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer abc.def.ghi' },
      });
      assert.equal(res.status, 503);
      const body = (await res.json()) as { code: string };
      assert.equal(body.code, 'AUTH_NOT_CONFIGURED');
    });
  });

  it('rejects weak or placeholder server secrets', () => {
    assert.equal(isWeakOrPlaceholderSecret('smart-inventory-secret-dev-2026', 16), true);
    assert.equal(isWeakOrPlaceholderSecret('smart-inventory-jwt-secret-dev-2026', 16), true);
    assert.equal(isWeakOrPlaceholderSecret('short', 16), true);
    assert.equal(
      resolveSupabaseAuthConfig({
        SUPABASE_URL: TEST_SUPABASE_ORIGIN,
        SUPABASE_JWT_SECRET: 'smart-inventory-jwt-secret-dev-2026',
      }).configured,
      false
    );
  });
});

describe('URL configuration safety & removal of demo bypasses and role management', () => {
  it('defaults VITE_API_URL to same-origin and never uses a publishable key as a URL', () => {
    assert.equal(buildApiUrl('/api/forecast/insights', ''), '/api/forecast/insights');
    assert.equal(buildApiUrl('/api/forecast/insights', undefined), '/api/forecast/insights');

    const keyAsUrl = resolveApiBaseUrlWithDetails(
      'sb_publishable_exampleKeyNeverUseAsUrl'
    );
    assert.equal(keyAsUrl.baseUrl, '');
    assert.equal(keyAsUrl.usedFallback, true);
    assert.equal(
      buildApiUrl('/api/forecast/insights', 'sb_publishable_exampleKeyNeverUseAsUrl'),
      '/api/forecast/insights'
    );

    const loopbackOnHosted = resolveApiBaseUrlWithDetails(
      'http://localhost:5000',
      'ais-dev-example.run.app'
    );
    assert.equal(loopbackOnHosted.baseUrl, '');
    assert.equal(loopbackOnHosted.usedFallback, true);

    const validOverride = resolveApiBaseUrlWithDetails(
      'https://api.example.com/',
      'app.example.com'
    );
    assert.equal(validOverride.baseUrl, 'https://api.example.com');
    assert.equal(validOverride.usedFallback, false);
  });

  it('rejects publishable key passed as VITE_SUPABASE_URL', () => {
    const invalid = validateSupabaseClientConfig(
      'sb_publishable_wrong_field',
      'some-anon-key'
    );
    assert.equal(invalid.valid, false);

    const swappedKey = validateSupabaseClientConfig(
      'https://proj.supabase.co',
      'https://proj.supabase.co'
    );
    assert.equal(swappedKey.valid, false);

    const valid = validateSupabaseClientConfig(
      'https://proj.supabase.co/',
      'sb_publishable_valid_key'
    );
    assert.equal(valid.valid, true);
    assert.equal(valid.url, 'https://proj.supabase.co');
  });

  it('confirms no hardcoded demo bypasses, URL tampering, role selection, or Role-not-configured dead ends remain', () => {
    const filesToCheck = [
      'src/context/AuthContext.tsx',
      'src/pages/Login.tsx',
      'src/components/layout/TopNavbar.tsx',
      'src/components/layout/Sidebar.tsx',
      'src/pages/Settings.tsx',
      'src/services/supabase.ts',
      'src/components/common/SupabaseStatusModal.tsx',
      'server/auth.ts',
      'server/app.ts',
    ];
    const apiConfigSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/apiConfig.ts'),
      'utf8'
    );
    assert.equal(apiConfigSrc.includes('import.meta.env'), false);
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), 'src/utils/roleSelection.ts')),
      false,
      'src/utils/roleSelection.ts must be deleted'
    );

    const forbiddenStrings = [
      'quickDemoLogin',
      'admin123',
      'staff123',
      'URLSearchParams',
      'isRoleConfigured',
      'Role not configured',
      'no verified role',
      'Owner, Admin, or Staff',
      'Privileged and operational actions are denied',
      'selectedLoginRole',
      'getRoleAccessLabel',
      '/api/auth/role',
      'user_roles',
      'Select Role',
      'role="radiogroup"',
    ];

    for (const relPath of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      for (const forbidden of forbiddenStrings) {
        assert.equal(
          content.includes(forbidden),
          false,
          `${relPath} must not contain "${forbidden}"`
        );
      }
    }
  });

  it('disables Vite HMR WebSockets in hosted preview/DISABLE_HMR mode and serves a no-WebSocket client shim', () => {
    const dummyServer = {} as http.Server;

    assert.equal(shouldDisableViteHmr({ DISABLE_HMR: 'true' }), true);
    assert.equal(shouldDisableViteHmr({ K_SERVICE: 'ais-dev-service' }), true);
    assert.equal(shouldDisableViteHmr({}), false);

    const hostedOpts = buildViteServerOptions({
      port: 3000,
      httpServer: dummyServer,
      env: { DISABLE_HMR: 'true' },
    });
    assert.equal(hostedOpts.hmr, false);
    assert.equal(hostedOpts.ws, false);

    const localOpts = buildViteServerOptions({
      port: 3000,
      httpServer: dummyServer,
      env: {},
    });
    assert.equal(localOpts.hmr, true);
    assert.deepEqual(localOpts.ws, { server: dummyServer });
    assert.equal(localOpts.port, 3000);

    // Shim must provide Vite client exports without any WebSocket calls or port 24678 targets
    assert.equal(NO_HMR_VITE_CLIENT_SHIM.includes('WebSocket'), false);
    assert.equal(NO_HMR_VITE_CLIENT_SHIM.includes('24678'), false);
    for (const expectedExport of [
      'export class ErrorOverlay',
      'export function createHotContext',
      'export function injectQuery',
      'export function updateStyle',
      'export function removeStyle',
    ]) {
      assert.equal(
        NO_HMR_VITE_CLIENT_SHIM.includes(expectedExport),
        true,
        `Missing shim export: ${expectedExport}`
      );
    }
  });
});

describe('Account status enforcement & clean-slate defaults', () => {
  it('rejects deleted or actively banned accounts returned by /auth/v1/user with 401', async () => {
    const config = resolveSupabaseAuthConfig({
      SUPABASE_URL: TEST_SUPABASE_ORIGIN,
      SUPABASE_ANON_KEY: 'sb_publishable_test_key_value',
    });
    const now = Math.floor(Date.now() / 1000);
    const token = makeHs256Jwt({
      sub: 'user-status-check',
      aud: 'authenticated',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      exp: now + 3600,
    });

    await assert.rejects(
      () =>
        verifySupabaseBearerToken(`Bearer ${token}`, {
          config,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                id: 'user-status-check',
                email: 'deactivated@company.example',
                deleted_at: '2026-02-01T00:00:00Z',
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            ),
        }),
      (e: unknown) => e instanceof AuthVerificationError && e.status === 401 && e.code === 'UNAUTHORIZED'
    );

    const futureBan = new Date((now + 3600) * 1000).toISOString();
    await assert.rejects(
      () =>
        verifySupabaseBearerToken(`Bearer ${token}`, {
          config,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                id: 'user-status-check',
                email: 'banned@company.example',
                banned_until: futureBan,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            ),
        }),
      (e: unknown) => e instanceof AuthVerificationError && e.status === 401 && e.code === 'UNAUTHORIZED'
    );
  });

  it('confirms clean-slate settings defaults and zero hardcoded 18% GST fallbacks or fabricated analytics metrics', () => {
    const filesToScan = [
      'src/services/storage.ts',
      'src/pages/NewSale.tsx',
      'src/pages/Settings.tsx',
      'src/components/sales/InvoiceModal.tsx',
      'server/sales.ts',
    ];

    for (const relPath of filesToScan) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      assert.equal(content.includes('|| 18'), false, `${relPath} must not contain || 18 tax fallback`);
      assert.equal(content.includes('?? 18'), false, `${relPath} must not contain ?? 18 tax fallback`);
      assert.equal(content.includes('+14.2%'), false, `${relPath} contains fabricated +14.2% metric`);
      assert.equal(content.includes('+6.8%'), false, `${relPath} contains fabricated +6.8% metric`);
      assert.equal(content.includes('+12.5%'), false, `${relPath} contains fabricated +12.5% metric`);
      assert.equal(
        content.includes('totalRevenue * 0.25'),
        false,
        `${relPath} contains fabricated revenue split`
      );
    }

    const storageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/storage.ts'), 'utf8');
    const initialSettingsMatch = storageSrc.match(/(?:export )?const INITIAL_(?:BUSINESS_)?SETTINGS:[\s\S]*?};/);
    assert.ok(initialSettingsMatch, 'INITIAL_BUSINESS_SETTINGS block must exist in storage.ts');
    const block = initialSettingsMatch[0];
    assert.match(block, /business_name:\s*''/);
    assert.match(block, /email:\s*''/);
    assert.match(block, /tax_percentage:\s*null/);
  });
});

describe('Google OAuth callback handling & common dashboard verification', () => {
  it('extracts friendly errors from canceled/failed OAuth callbacks and ignores valid auth code callbacks', () => {
    assert.equal(
      extractOAuthCallbackError({
        search: '?error=access_denied&error_description=User+denied+access',
      }),
      'Google sign-in was canceled or access was denied.'
    );

    assert.equal(
      extractOAuthCallbackError({
        hash: '#error=access_denied&error_code=access_denied&error_description=Cancelled+by+user',
      }),
      'Google sign-in was canceled or access was denied.'
    );

    assert.equal(
      extractOAuthCallbackError({
        search: '?error=server_error&error_description=Unable+to+exchange+external+code',
      }),
      'Unable to exchange external code'
    );

    assert.equal(extractOAuthCallbackError({ search: '?code=pkce-auth-code-123' }), null);
    assert.equal(extractOAuthCallbackError({ search: '', hash: '#access_token=abc' }), null);
  });

  it('grants dashboard & API access directly to verified Google OAuth users without any role check or user_roles lookup', async () => {
    const config = resolveSupabaseAuthConfig({
      SUPABASE_URL: TEST_SUPABASE_ORIGIN,
      SUPABASE_ANON_KEY: 'sb_publishable_test_key_value',
    });
    const now = Math.floor(Date.now() / 1000);
    const googleToken = makeHs256Jwt({
      sub: 'google-oauth-user-1',
      aud: 'authenticated',
      iss: `${TEST_SUPABASE_ORIGIN}/auth/v1`,
      email: 'new.google.user@gmail.com',
      exp: now + 3600,
    });

    const mockFetch: typeof fetch = async (url, init) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/auth/v1/user') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            id: 'google-oauth-user-1',
            email: 'new.google.user@gmail.com',
            email_confirmed_at: '2026-03-01T00:00:00Z',
            app_metadata: { provider: 'google', providers: ['google'] },
            user_metadata: {
              name: 'Google New User',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    };

    const verified = await verifySupabaseBearerToken(`Bearer ${googleToken}`, {
      config,
      fetchImpl: mockFetch,
    });

    assert.equal(verified.id, 'google-oauth-user-1');
    assert.equal(verified.name, 'Google New User');
    assert.equal('role' in verified, false);
    assert.equal('roleLabel' in verified, false);

    const app = createApiApp({
      authOptions: {
        config,
        fetchImpl: mockFetch,
      },
    });

    await withServer(app, async baseUrl => {
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${googleToken}` },
      });
      assert.equal(meRes.status, 200);
      const meBody = (await meRes.json()) as {
        authenticated: boolean;
        user: Record<string, unknown>;
      };
      assert.equal(meBody.authenticated, true);
      assert.equal(meBody.user.id, 'google-oauth-user-1');
      assert.equal(meBody.user.name, 'Google New User');
      assert.equal('role' in meBody.user, false);
      assert.equal('roleLabel' in meBody.user, false);

      // Google-authenticated user reaches /api/sales validation (400 empty cart) cleanly
      const posRes = await fetch(`${baseUrl}/api/sales`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${googleToken}`,
        },
        body: JSON.stringify({ client_request_id: 'req-google-1234', items: [], payment_method: 'Cash' }),
      });
      assert.equal(posRes.status, 400);
      assert.equal(((await posRes.json()) as { code: string }).code, 'VALIDATION_ERROR');
    });
  });

  it('verifies Google OAuth signInWithOAuth integration in AuthContext + Login without role selection', () => {
    const authSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/context/AuthContext.tsx'),
      'utf8'
    );
    const loginSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/Login.tsx'),
      'utf8'
    );

    assert.match(authSrc, /signInWithOAuth\(/);
    assert.match(authSrc, /provider:\s*['"]google['"]/);
    assert.match(authSrc, /window\.location\.origin/);
    assert.equal(loginSrc.includes('Continue with Google'), true);
    assert.equal(loginSrc.includes('>OR<'), true);
    assert.equal(loginSrc.includes('Select Role'), false);
  });
});

describe('Account registration (Sign Up) validation & security', () => {
  it('rejects missing name, invalid email, short passwords (<8 chars), and mismatched passwords', () => {
    const missingName = validateRegistrationInput({
      fullName: '   ',
      email: 'jane@company.com',
      password: 'StrongPassword1',
      confirmPassword: 'StrongPassword1',
    });
    assert.equal(missingName.valid, false);

    const invalidEmail = validateRegistrationInput({
      fullName: 'Jane Doe',
      email: 'not-an-email',
      password: 'StrongPassword1',
      confirmPassword: 'StrongPassword1',
    });
    assert.equal(invalidEmail.valid, false);

    const shortPassword = validateRegistrationInput({
      fullName: 'Jane Doe',
      email: 'jane@company.com',
      password: 'short7',
      confirmPassword: 'short7',
    });
    assert.equal(shortPassword.valid, false);
    if (!shortPassword.valid) {
      assert.match(shortPassword.error, /at least 8 characters/i);
    }

    const mismatched = validateRegistrationInput({
      fullName: 'Jane Doe',
      email: 'jane@company.com',
      password: 'StrongPassword1',
      confirmPassword: 'DifferentPassword2',
    });
    assert.equal(mismatched.valid, false);
    if (!mismatched.valid) {
      assert.match(mismatched.error, /do not match/i);
    }

    const valid = validateRegistrationInput({
      fullName: '  Jane   Doe  ',
      email: '  JANE@Company.COM ',
      password: 'StrongPassword1',
      confirmPassword: 'StrongPassword1',
    });
    assert.deepEqual(valid, {
      valid: true,
      cleanName: 'Jane Doe',
      cleanEmail: 'jane@company.com',
    });
  });

  it('calls signUp with trimmed full_name and handles email-confirmation, auto-confirm session, and duplicate errors cleanly', async () => {
    const capturedCalls: unknown[] = [];

    const confirmRes = await performSupabaseRegistration({
      input: {
        fullName: '  Alice   Operator  ',
        email: 'Alice@Company.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
      },
      emailRedirectTo: 'https://app.example.com',
      signUp: async args => {
        capturedCalls.push(args);
        return {
          data: {
            user: { identities: [{ id: 'identity-1' }] },
            session: null,
          },
          error: null,
        };
      },
    });

    assert.equal(capturedCalls.length, 1);
    assert.deepEqual(capturedCalls[0], {
      email: 'alice@company.com',
      password: 'StrongPassword1',
      options: {
        data: { full_name: 'Alice Operator' },
        emailRedirectTo: 'https://app.example.com',
      },
    });
    assert.equal(confirmRes.kind, 'confirmation_required');

    const autoConfirmSession = { access_token: 'jwt-new-user', user: { id: 'u-2' } };
    const sessionRes = await performSupabaseRegistration({
      input: {
        fullName: 'Bob Manager',
        email: 'bob@company.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
      },
      emailRedirectTo: 'https://app.example.com',
      signUp: async () => ({
        data: {
          user: { identities: [{ id: 'identity-2' }] },
          session: autoConfirmSession,
        },
        error: null,
      }),
    });
    assert.deepEqual(sessionRes, { kind: 'session', session: autoConfirmSession });

    const duplicateRes = await performSupabaseRegistration({
      input: {
        fullName: 'Bob Manager',
        email: 'bob@company.com',
        password: 'StrongPassword1',
        confirmPassword: 'StrongPassword1',
      },
      emailRedirectTo: 'https://app.example.com',
      signUp: async () => ({
        data: {
          user: { identities: [] },
          session: null,
        },
        error: null,
      }),
    });
    assert.equal(duplicateRes.kind, 'error');
    if (duplicateRes.kind === 'error') {
      assert.match(duplicateRes.message, /already exists/i);
    }
  });

  it('confirms AuthContext uses supabase.auth.signUp and preserves Google OAuth in both modes without roles', () => {
    const authSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/context/AuthContext.tsx'),
      'utf8'
    );
    const loginSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/Login.tsx'),
      'utf8'
    );

    assert.match(authSrc, /supabase\.auth\.signUp\(/);
    assert.equal(loginSrc.includes('Create Account'), true);
    assert.equal(loginSrc.includes('Confirm Password'), true);
    assert.equal(loginSrc.includes('Continue with Google'), true);
    assert.equal(loginSrc.includes('Select Role'), false);
    assert.equal(authSrc.includes('syncRoleWithServer'), false);
  });
});
