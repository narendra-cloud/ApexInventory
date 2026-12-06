import React, {
  createContext,
  useContext,
  useState,
  useEffect,
} from 'react';
import type { User } from '../types';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  fbSignOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updatePassword as fbUpdatePassword,
  FirebaseUser,
} from '../services/firebase';
import type { RegistrationInput } from '../utils/authValidation';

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

// Clean up legacy storage
try {
  localStorage.removeItem('smart_inventory_auth_user');
  localStorage.removeItem('apex_login_selected_role');
  localStorage.removeItem('apex_login_role_pending');
} catch {
  // ignore
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser: FirebaseUser | null) => {
      if (!fbUser) {
        setUser(null);
        setAccessToken(null);
        setIsAuthLoading(false);
        return;
      }

      try {
        const token = await fbUser.getIdToken();
        setAccessToken(token);
        setUser({
          id: fbUser.uid,
          name: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
          email: fbUser.email || '',
          created_at: fbUser.metadata.creationTime || new Date().toISOString(),
        });
        setAuthError(null);
      } catch {
        setUser(null);
        setAccessToken(null);
        setAuthError('Could not verify authentication session.');
      } finally {
        setIsAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return {
        success: false,
        message: 'Email address and password are required.',
      };
    }

    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const token = await cred.user.getIdToken();
      setAccessToken(token);
      setUser({
        id: cred.user.uid,
        name: cred.user.displayName || cred.user.email?.split('@')[0] || 'User',
        email: cred.user.email || '',
        created_at: cred.user.metadata.creationTime || new Date().toISOString(),
      });
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid email or password.';
      const safeMessage = msg.toLowerCase().includes('invalid-credential') || msg.toLowerCase().includes('user-not-found') || msg.toLowerCase().includes('wrong-password')
        ? 'Invalid email or password. Please verify your credentials and try again.'
        : msg;
      setAuthError(safeMessage);
      return { success: false, message: safeMessage };
    }
  };

  const register = async (input: RegistrationInput): Promise<RegisterResult> => {
    setAuthError(null);
    const cleanEmail = input.email.trim().toLowerCase();
    if (!cleanEmail || !input.password || !input.fullName) {
      return { success: false, message: 'All registration fields are required.' };
    }

    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, input.password);
      const token = await cred.user.getIdToken();
      setAccessToken(token);
      setUser({
        id: cred.user.uid,
        name: input.fullName.trim(),
        email: cred.user.email || cleanEmail,
        created_at: cred.user.metadata.creationTime || new Date().toISOString(),
      });
      return { success: true, requiresEmailConfirmation: false };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to create your account.';
      setAuthError(msg);
      return { success: false, message: msg };
    }
  };

  const loginWithGoogle = async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const token = await cred.user.getIdToken();
      setAccessToken(token);
      setUser({
        id: cred.user.uid,
        name: cred.user.displayName || cred.user.email?.split('@')[0] || 'User',
        email: cred.user.email || '',
        created_at: cred.user.metadata.creationTime || new Date().toISOString(),
      });
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was canceled or failed.';
      setAuthError(msg);
      return { success: false, message: msg };
    }
  };

  const requestPasswordReset = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, message: 'Enter a valid email address.' };
    }

    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return {
        success: true,
        message: 'Password reset email sent if account exists.',
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Unable to send password reset email.',
      };
    }
  };

  const completePasswordReset = async (newPassword: string) => {
    if (!auth.currentUser || newPassword.length < 8) {
      return { success: false, message: 'Password must be at least 8 characters.' };
    }

    try {
      await fbUpdatePassword(auth.currentUser, newPassword);
      setIsPasswordRecovery(false);
      return { success: true, message: 'Password updated successfully.' };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Could not update password.',
      };
    }
  };

  const logout = async () => {
    try {
      await fbSignOut(auth);
    } catch {
      // ignore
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
