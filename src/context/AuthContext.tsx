import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import type { User } from '../types';
import { supabase } from '../services/supabase';
import { buildApiUrl } from '../utils/apiConfig';
import { consumeOAuthCallbackErrorFromWindow } from '../utils/oauthCallback';
import {
  performSupabaseRegistration,
  type RegistrationInput,
} from '../utils/authValidation';

export interface RegisterResult {
  success: boolean;
  requiresEmailConfirmation?: boolean;
  message?: string;
}

interface AuthContextType {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  isPasswordRecovery: boolean;
  authError: string | null;
  login: (
    email: string,
    pass: string
  ) => Promise<{ success: boolean; message?: string }>;
  register: (input: RegistrationInput) => Promise<RegisterResult>;
  loginWithGoogle: () => Promise<{ success: boolean; message?: string }>;
  requestPasswordReset: (
    email: string
  ) => Promise<{ success: boolean; message: string }>;
  completePasswordReset: (
    newPassword: string
  ) => Promise<{ success: boolean; message: string }>;
  clearAuthError: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Clean up any legacy browser-stored identity or role keys
try {
  localStorage.removeItem('smart_inventory_auth_user');
  localStorage.removeItem('apex_login_selected_role');
  localStorage.removeItem('apex_login_role_pending');
} catch {
  // ignore storage errors
}

interface VerifyMeResponse {
  authenticated?: boolean;
  user?: {
    id: string;
    email: string;
    name: string;
  };
  error?: string;
  code?: string;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const verificationSeqRef = useRef(0);

  const verifySessionWithServer = useCallback(
    async (
      session: Session | null
    ): Promise<{ verifiedUser: User | null; errorMessage?: string }> => {
      if (!session?.access_token) {
        return { verifiedUser: null };
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      try {
        const res = await fetch(buildApiUrl('/api/auth/me'), {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          signal: controller.signal,
        });

        const body = (await res.json().catch(() => ({}))) as VerifyMeResponse;

        if (!res.ok || !body.authenticated || !body.user) {
          return {
            verifiedUser: null,
            errorMessage:
              body.error ||
              'Your session could not be verified. Please sign in again.',
          };
        }

        const verifiedUser: User = {
          id: body.user.id,
          name: body.user.name,
          email: body.user.email,
          created_at: session.user?.created_at || new Date().toISOString(),
        };

        return { verifiedUser };
      } catch {
        // Fail closed when verification endpoint is unreachable
        return {
          verifiedUser: null,
          errorMessage:
            'Authentication verification server is unreachable. Access remains locked until verified.',
        };
      } finally {
        clearTimeout(timeoutId);
      }
    },
    []
  );

  const applySession = useCallback(
    async (session: Session | null, event?: string) => {
      const seq = ++verificationSeqRef.current;

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (!session?.access_token) {
        if (seq === verificationSeqRef.current) {
          setUser(null);
          setAccessToken(null);
          setIsAuthLoading(false);
        }
        return;
      }

      const { verifiedUser, errorMessage } =
        await verifySessionWithServer(session);

      if (seq !== verificationSeqRef.current) return;

      if (!verifiedUser) {
        setUser(null);
        setAccessToken(null);
        if (errorMessage) {
          setAuthError(errorMessage);
        }
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {
          // ignore
        }
      } else {
        setUser(verifiedUser);
        setAccessToken(session.access_token);
        setAuthError(null);
      }

      setIsAuthLoading(false);
    },
    [verifySessionWithServer]
  );

  useEffect(() => {
    let mounted = true;
    const oauthCallbackError = consumeOAuthCallbackErrorFromWindow();

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setUser(null);
          setAccessToken(null);
          setAuthError(oauthCallbackError || error.message);
          setIsAuthLoading(false);
          return;
        }
        if (!data.session && oauthCallbackError) {
          setAuthError(oauthCallbackError);
        }
        void applySession(data.session);
      })
      .catch(() => {
        if (!mounted) return;
        setUser(null);
        setAccessToken(null);
        if (oauthCallbackError) {
          setAuthError(oauthCallbackError);
        }
        setIsAuthLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;
        void applySession(session, event);
      }
    );

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [applySession]);

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return {
        success: false,
        message: 'Email address and password are required.',
      };
    }

    setAuthError(null);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.session) {
      setUser(null);
      setAccessToken(null);
      const rawMessage = error?.message || '';
      const safeMessage = rawMessage.toLowerCase().includes('invalid login credentials')
        ? 'Invalid email or password. Please verify your credentials and try again.'
        : rawMessage || 'Invalid email or password. Please verify your credentials and try again.';
      return {
        success: false,
        message: safeMessage,
      };
    }

    const { verifiedUser, errorMessage } = await verifySessionWithServer(
      data.session
    );

    if (!verifiedUser) {
      setUser(null);
      setAccessToken(null);
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // ignore
      }
      const msg =
        errorMessage ||
        'Session could not be verified with the server. Sign-in was rejected.';
      setAuthError(msg);
      return { success: false, message: msg };
    }

    setUser(verifiedUser);
    setAccessToken(data.session.access_token);
    setIsPasswordRecovery(false);
    setAuthError(null);
    return { success: true };
  };

  const register = async (input: RegistrationInput): Promise<RegisterResult> => {
    setAuthError(null);
    const emailRedirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;

    try {
      const outcome = await performSupabaseRegistration<Session>({
        input,
        emailRedirectTo,
        signUp: args => supabase.auth.signUp(args),
      });

      if (outcome.kind === 'error') {
        return { success: false, message: outcome.message };
      }

      if (outcome.kind === 'confirmation_required') {
        return {
          success: true,
          requiresEmailConfirmation: true,
          message: outcome.message,
        };
      }

      const { verifiedUser, errorMessage } = await verifySessionWithServer(
        outcome.session
      );

      if (!verifiedUser) {
        setUser(null);
        setAccessToken(null);
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {
          // ignore
        }
        const msg =
          errorMessage ||
          'Session could not be verified with the server. Registration session was rejected.';
        setAuthError(msg);
        return { success: false, message: msg };
      }

      setUser(verifiedUser);
      setAccessToken(outcome.session.access_token);
      setIsPasswordRecovery(false);
      setAuthError(null);
      return {
        success: true,
        requiresEmailConfirmation: false,
      };
    } catch (err: unknown) {
      return {
        success: false,
        message:
          err instanceof Error
            ? err.message
            : 'Unable to create your account right now. Please try again.',
      };
    }
  };

  const loginWithGoogle = async () => {
    setAuthError(null);
    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;

    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
        },
      });

      if (error) {
        const msg =
          error.message || 'Unable to start Google sign-in. Please try again.';
        setAuthError(msg);
        return { success: false, message: msg };
      }

      if (!data?.url) {
        const msg = 'Google sign-in redirect URL could not be generated.';
        setAuthError(msg);
        return { success: false, message: msg };
      }

      return { success: true };
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to connect to Google sign-in. Please try again.';
      setAuthError(msg);
      return { success: false, message: msg };
    }
  };

  const requestPasswordReset = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        message: 'Enter a valid email address to receive a password reset link.',
      };
    }

    const redirectTo =
      typeof window !== 'undefined' ? window.location.origin : undefined;

    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo,
    });

    if (error) {
      return {
        success: false,
        message: error.message || 'Unable to send password reset email.',
      };
    }

    return {
      success: true,
      message:
        'If an account exists for that email address, a password reset link has been sent.',
    };
  };

  const completePasswordReset = async (newPassword: string) => {
    if (!newPassword || newPassword.length < 8) {
      return {
        success: false,
        message: 'New password must be at least 8 characters long.',
      };
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return {
        success: false,
        message: error.message || 'Could not update password.',
      };
    }

    setIsPasswordRecovery(false);
    return {
      success: true,
      message: 'Your password has been updated successfully.',
    };
  };

  const logout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore network error on local sign-out
    } finally {
      setUser(null);
      setAccessToken(null);
      setIsPasswordRecovery(false);
      setAuthError(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        isAuthenticated: Boolean(user && accessToken),
        isAuthLoading,
        isPasswordRecovery,
        authError,
        login,
        register,
        loginWithGoogle,
        requestPasswordReset,
        completePasswordReset,
        clearAuthError: () => setAuthError(null),
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
