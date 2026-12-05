export interface RegistrationInput {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export type RegistrationValidationResult =
  | {
      valid: true;
      cleanName: string;
      cleanEmail: string;
    }
  | {
      valid: false;
      error: string;
    };

export interface SignUpOutcome {
  success: boolean;
  requiresEmailConfirmation?: boolean;
  message?: string;
}

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export function validateRegistrationInput(
  input: RegistrationInput
): RegistrationValidationResult {
  const cleanName = (input.fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleanName) {
    return {
      valid: false,
      error: 'Please enter your full name.',
    };
  }

  if (cleanName.length > 120) {
    return {
      valid: false,
      error: 'Full name must be 120 characters or fewer.',
    };
  }

  const cleanEmail = (input.email || '').trim().toLowerCase();
  if (!cleanEmail || !EMAIL_FORMAT_REGEX.test(cleanEmail)) {
    return {
      valid: false,
      error: 'Please enter a valid work email address.',
    };
  }

  const password = input.password || '';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }

  const confirmPassword = input.confirmPassword || '';
  if (!confirmPassword) {
    return {
      valid: false,
      error: 'Please confirm your password.',
    };
  }

  if (password !== confirmPassword) {
    return {
      valid: false,
      error: 'Passwords do not match. Please re-enter the same password.',
    };
  }

  return {
    valid: true,
    cleanName,
    cleanEmail,
  };
}

export function mapSignUpErrorMessage(rawMessage: string): string {
  const lower = (rawMessage || '').toLowerCase();
  if (
    lower.includes('already registered') ||
    lower.includes('user already exists')
  ) {
    return 'An account with this email already exists. Please sign in or reset your password.';
  }
  return rawMessage || 'Unable to create your account. Please try again.';
}

export function isDuplicateObfuscatedSignUp(
  user: { identities?: unknown[] } | null | undefined,
  session: unknown
): boolean {
  return Boolean(
    user &&
      Array.isArray(user.identities) &&
      user.identities.length === 0 &&
      !session
  );
}

export interface SupabaseSignUpParams {
  email: string;
  password: string;
  options: {
    data: { full_name: string };
    emailRedirectTo?: string;
  };
}

export async function performSupabaseRegistration<TSession>(params: {
  input: RegistrationInput;
  emailRedirectTo?: string;
  signUp: (args: SupabaseSignUpParams) => Promise<{
    data: {
      user: { identities?: unknown[] } | null;
      session: TSession | null;
    } | null;
    error: { message?: string } | null;
  }>;
}): Promise<
  | { kind: 'error'; message: string }
  | { kind: 'confirmation_required'; message: string }
  | { kind: 'session'; session: TSession }
> {
  const validation = validateRegistrationInput(params.input);
  if (!validation.valid) {
    return { kind: 'error', message: validation.error };
  }

  const { data, error } = await params.signUp({
    email: validation.cleanEmail,
    password: params.input.password,
    options: {
      data: {
        full_name: validation.cleanName,
      },
      emailRedirectTo: params.emailRedirectTo,
    },
  });

  if (error) {
    return {
      kind: 'error',
      message: mapSignUpErrorMessage(error.message || ''),
    };
  }

  if (isDuplicateObfuscatedSignUp(data?.user, data?.session)) {
    return {
      kind: 'error',
      message:
        'An account with this email already exists. Please sign in or reset your password.',
    };
  }

  if (!data?.session) {
    return {
      kind: 'confirmation_required',
      message:
        'Account created! Please check your email inbox and click the verification link before signing in.',
    };
  }

  return {
    kind: 'session',
    session: data.session,
  };
}
