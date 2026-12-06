import React, { useState, useEffect } from 'react';
import {
  Boxes,
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  TrendingUp,
  BarChart3,
  Database,
  CheckCircle2,
  KeyRound,
  Loader2,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { auth, fbSignOut } from '../services/firebase';
import { showToast } from '../components/common/Toast';
import { Modal } from '../components/common/Modal';
import {
  MIN_PASSWORD_LENGTH,
  validateRegistrationInput,
} from '../utils/authValidation';

interface LoginPageProps {
  onSuccess: () => void;
}

export const Login: React.FC<LoginPageProps> = ({ onSuccess }) => {
  const {
    login,
    register,
    loginWithGoogle,
    logout,
    authError,
    clearAuthError,
    isPasswordRecovery,
    requestPasswordReset,
    completePasswordReset,
  } = useAuth();

  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successBanner, setSuccessBanner] = useState('');

  // Forgot Password Modal state
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetFeedback, setResetFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isSendingReset, setIsSendingReset] = useState(false);

  // Password Recovery Update state
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const displayedError = errorMessage || authError || '';
  const isEmbeddedFrame =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageShow = () => {
      setIsGoogleSubmitting(false);
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const switchAuthMode = (nextMode: 'signin' | 'register') => {
    setAuthMode(nextMode);
    setErrorMessage('');
    clearAuthError();
    if (nextMode === 'register') {
      setSuccessBanner('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessBanner('');
    clearAuthError();

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMessage('Please enter both your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await login(cleanEmail, password);
      if (res.success) {
        showToast(
          'Signed in successfully',
          'success',
          'Session verified with Supabase Authentication.'
        );
        onSuccess();
      } else {
        setErrorMessage(
          res.message || 'Invalid email or password. Please check your credentials.'
        );
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to sign in right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessBanner('');
    clearAuthError();

    const validation = validateRegistrationInput({
      fullName,
      email,
      password,
      confirmPassword,
    });

    if (!validation.valid) {
      setErrorMessage(validation.error);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await register({
        fullName: validation.cleanName,
        email: validation.cleanEmail,
        password,
        confirmPassword,
      });

      if (!res.success) {
        setErrorMessage(
          res.message || 'Unable to create your account. Please try again.'
        );
        return;
      }

      if (res.requiresEmailConfirmation) {
        setSuccessBanner(
          res.message ||
            'Account created! Please check your email inbox and click the verification link before signing in.'
        );
        setEmail(validation.cleanEmail);
        setFullName('');
        setPassword('');
        setConfirmPassword('');
        setAuthMode('signin');
        showToast(
          'Verification Email Sent',
          'success',
          'Check your inbox and verify your email before signing in.'
        );
        return;
      }

      showToast(
        'Account created & signed in',
        'success',
        'Session verified with Supabase Authentication.'
      );
      onSuccess();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to create your account right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage('');
    setSuccessBanner('');
    clearAuthError();
    setIsGoogleSubmitting(true);

    try {
      const res = await loginWithGoogle();
      if (!res.success) {
        setErrorMessage(
          res.message || 'Unable to sign in with Google. Please try again.'
        );
        setIsGoogleSubmitting(false);
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to sign in with Google right now. Please try again.'
      );
      setIsGoogleSubmitting(false);
    }
  };

  const handleSendPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetFeedback(null);
    setIsSendingReset(true);
    try {
      const result = await requestPasswordReset(resetEmail);
      setResetFeedback({
        type: result.success ? 'success' : 'error',
        message: result.message,
      });
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleCompleteRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError('');
    if (newPassword !== confirmNewPassword) {
      setRecoveryError('Passwords do not match.');
      return;
    }
    setIsUpdatingPassword(true);
    try {
      const result = await completePasswordReset(newPassword);
      if (result.success) {
        showToast('Password Updated', 'success', result.message);
        setNewPassword('');
        setConfirmNewPassword('');
        onSuccess();
      } else {
        setRecoveryError(result.message);
      }
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F1F3EB] text-[#242820] font-sans antialiased selection:bg-[#A3CC68] selection:text-[#242820]">
      {/* Left Panel: Enterprise Product Overview */}
      <div className="hidden lg:flex lg:w-1/2 relative flex-col justify-between p-12 xl:p-16 border-r border-[#E5E9DF] bg-[#EDF0E7] overflow-hidden">
        <div className="absolute top-0 -left-20 h-96 w-96 rounded-full bg-[#A3CC68]/20 blur-3xl pointer-events-none" />
        <div className="absolute bottom-10 right-0 h-96 w-96 rounded-full bg-[#8B94C8]/15 blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#A3CC68] text-[#242820] shadow-sm border border-[#93BE58]">
              <Boxes className="h-6 w-6" />
            </div>
            <div>
              <span className="text-xl font-bold tracking-tight text-[#242820]">
                ApexInventory
              </span>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#596054]">
                Smart Inventory &amp; Sales Suite
              </p>
            </div>
          </div>

          <div className="mt-16 max-w-lg">
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#E5E9DF] bg-[#E8F0DE] px-3 py-1 text-xs font-semibold text-[#242820] mb-6">
              <ShieldCheck className="h-3.5 w-3.5 text-[#4B7A2C]" />
              <span>Authenticated Inventory &amp; POS Workspace</span>
            </div>

            <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-[#242820] leading-tight">
              Operational control for modern commerce and distribution.
            </h1>

            <p className="mt-4 text-sm text-[#596054] leading-relaxed">
              Manage inventory levels, process POS checkouts, track stock movements, and monitor demand trends in one unified, server-verified workspace.
            </p>
          </div>
        </div>

        <div className="relative z-10 my-8 space-y-3 max-w-md">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#E5E9DF] bg-white p-4 shadow-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E8F0DE] text-[#4B7A2C] mb-2.5">
                <TrendingUp className="h-4 w-4" />
              </div>
              <h3 className="text-xs font-bold text-[#242820]">Atomic Stock Sync</h3>
              <p className="text-[11px] text-[#596054] mt-1">
                Server-validated pricing, tax calculation, and stock deduction
              </p>
            </div>

            <div className="rounded-2xl border border-[#E5E9DF] bg-white p-4 shadow-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B94C8]/15 text-[#58629B] mb-2.5">
                <BarChart3 className="h-4 w-4" />
              </div>
              <h3 className="text-xs font-bold text-[#242820]">Demand Forecasts</h3>
              <p className="text-[11px] text-[#596054] mt-1">
                Timezone-accurate sales trends and reorder planning
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E9DF] bg-white px-4 py-3 flex items-center justify-between text-xs shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#80BD55]" />
              <span className="font-semibold text-[#242820]">
                Supabase Auth &amp; PostgreSQL
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#4B7A2C] font-semibold">
              Session Verified
            </span>
          </div>
        </div>

        <div className="relative z-10 text-xs text-[#596054] border-t border-[#E5E9DF] pt-5 flex items-center justify-between font-medium">
          <span>ApexInventory &bull; Inventory &amp; POS</span>
          <span className="font-mono text-[#596054]">Authenticated Workspace Access</span>
        </div>
      </div>

      {/* Right Panel: Sign-In Form */}
      <div className="flex flex-1 flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 xl:px-24 bg-[#F1F3EB]">
        <div className="mx-auto w-full max-w-md rounded-2xl bg-white border border-[#E5E9DF] p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#A3CC68] text-[#242820] shadow-sm">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-[#242820]">
                ApexInventory
              </span>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#596054]">
                Smart Inventory &amp; Sales Suite
              </p>
            </div>
          </div>

          {isPasswordRecovery ? (
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#242820]">
                Set a new password
              </h2>
              <p className="mt-2 text-xs text-[#596054]">
                Enter a strong password (minimum 8 characters) to complete account recovery.
              </p>

              {recoveryError && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl bg-[#E97979]/15 border border-[#E97979]/50 p-3 text-xs text-[#9B3333]"
                >
                  {recoveryError}
                </div>
              )}

              <form onSubmit={handleCompleteRecovery} className="mt-5 space-y-4 text-xs">
                <div>
                  <label
                    htmlFor="recovery-new-password"
                    className="block text-xs font-bold uppercase tracking-wider text-[#242820] mb-1.5"
                  >
                    New Password
                  </label>
                  <input
                    id="recovery-new-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 px-3.5 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="recovery-confirm-password"
                    className="block text-xs font-bold uppercase tracking-wider text-[#242820] mb-1.5"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="recovery-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={e => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 px-3.5 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#A3CC68] hover:bg-[#93BE58] text-[#242820] py-3 font-bold text-sm border border-[#93BE58] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{isUpdatingPassword ? 'Updating Password...' : 'Update Password'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex w-full items-center justify-center rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] hover:bg-[#DCE8CE] text-[#242820] py-2.5 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Sign Out / Cancel Recovery
                </button>
              </form>
            </div>
          ) : (
            <>
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="mb-5 grid grid-cols-2 rounded-xl border border-[#E5E9DF] bg-[#F1F3EB] p-1 text-xs font-bold"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signin'}
                  disabled={isSubmitting || isGoogleSubmitting}
                  onClick={() => switchAuthMode('signin')}
                  className={`rounded-lg py-2 transition-all cursor-pointer disabled:cursor-not-allowed ${
                    authMode === 'signin'
                      ? 'bg-white text-[#242820] shadow-2xs border border-[#E5E9DF]'
                      : 'text-[#596054] hover:text-[#242820]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'register'}
                  disabled={isSubmitting || isGoogleSubmitting}
                  onClick={() => switchAuthMode('register')}
                  className={`rounded-lg py-2 transition-all cursor-pointer disabled:cursor-not-allowed ${
                    authMode === 'register'
                      ? 'bg-white text-[#242820] shadow-2xs border border-[#E5E9DF]'
                      : 'text-[#596054] hover:text-[#242820]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#242820]">
                  {authMode === 'signin'
                    ? 'Sign in to your account'
                    : 'Create your account'}
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-[#596054]">
                  {authMode === 'signin'
                    ? 'Enter your Supabase-registered email and password or continue with Google to open the shared workspace.'
                    : 'Register a new ApexInventory account with your work email to access the shared inventory and POS dashboard.'}
                </p>
              </div>

              <div className="mt-4 px-3 py-2 rounded-xl bg-[#E8F0DE] border border-[#E5E9DF] flex items-center gap-2 text-[11px] text-[#242820]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#4B7A2C] shrink-0" />
                <span>
                  Protected by Supabase Authentication &amp; server-side token verification
                </span>
              </div>

              {successBanner && (
                <div
                  role="status"
                  className="mt-4 rounded-xl bg-[#E8F0DE] border border-[#80BD55]/50 p-3 text-xs text-[#242820] flex items-start gap-2"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#4B7A2C] shrink-0 mt-0.5" />
                  <span>{successBanner}</span>
                </div>
              )}

              {displayedError && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl bg-[#E97979]/15 border border-[#E97979]/50 p-3 text-xs text-[#9B3333] flex flex-col gap-1.5"
                >
                  <div className="flex items-start gap-2">
                    <span className="font-bold" aria-hidden="true">!</span>
                    <span>{displayedError}</span>
                  </div>
                  {(displayedError.toLowerCase().includes('token') || displayedError.toLowerCase().includes('session') || displayedError.toLowerCase().includes('expired')) && (
                    <button
                      type="button"
                      onClick={async () => {
                        localStorage.clear();
                        try {
                          await fbSignOut(auth);
                        } catch {}
                        window.location.reload();
                      }}
                      className="self-start mt-1 font-bold underline hover:text-[#7A1D1D] transition-colors"
                    >
                      Click here to Clear Session & Refresh
                    </button>
                  )}
                </div>
              )}

              {authMode === 'signin' ? (
                <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-xs">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-bold uppercase tracking-wider text-[#242820] mb-1.5"
                    >
                      Work Email Address
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
                      <input
                        id="login-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={e => {
                          setEmail(e.target.value);
                          setErrorMessage('');
                          clearAuthError();
                        }}
                        placeholder="name@company.com"
                        className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 pl-10 pr-4 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-bold uppercase tracking-wider text-[#242820]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(email.trim());
                          setResetFeedback(null);
                          setIsForgotPasswordOpen(true);
                        }}
                        className="text-xs text-[#58629B] hover:text-[#242820] font-semibold transition cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={e => {
                          setPassword(e.target.value);
                          setErrorMessage('');
                          clearAuthError();
                        }}
                        placeholder="Enter your password"
                        className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 pl-10 pr-10 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none transition-all"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword(prev => !prev)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#596054] hover:text-[#242820] transition cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || isGoogleSubmitting}
                    className="mt-2 flex w-full items-center justify-between px-5 py-3 rounded-xl font-bold text-sm bg-[#A3CC68] hover:bg-[#93BE58] text-[#242820] shadow-sm border border-[#93BE58] transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <span>{isSubmitting ? 'Verifying Credentials...' : 'Sign In'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegisterSubmit} noValidate className="mt-5 space-y-3.5 text-xs">
                  <div>
                    <label
                      htmlFor="register-full-name"
                      className="block text-xs font-bold uppercase tracking-wider text-[#242820] mb-1.5"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
                      <input
                        id="register-full-name"
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={e => {
                          setFullName(e.target.value);
                          setErrorMessage('');
                          clearAuthError();
                        }}
                        placeholder="Jane Doe"
                        className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 pl-10 pr-4 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="register-email"
                      className="block text-xs font-bold uppercase tracking-wider text-[#242820] mb-1.5"
                    >
                      Work Email Address
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
                      <input
                        id="register-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={e => {
                          setEmail(e.target.value);
                          setErrorMessage('');
                          clearAuthError();
                        }}
                        placeholder="name@company.com"
                        className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 pl-10 pr-4 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="register-password"
                      className="block text-xs font-bold uppercase tracking-wider text-[#242820] mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
                      <input
                        id="register-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={MIN_PASSWORD_LENGTH}
                        autoComplete="new-password"
                        value={password}
                        onChange={e => {
                          setPassword(e.target.value);
                          setErrorMessage('');
                          clearAuthError();
                        }}
                        placeholder="Minimum 8 characters"
                        className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 pl-10 pr-10 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none transition-all"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword(prev => !prev)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#596054] hover:text-[#242820] transition cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[#596054]">
                      Minimum {MIN_PASSWORD_LENGTH} characters required.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="register-confirm-password"
                      className="block text-xs font-bold uppercase tracking-wider text-[#242820] mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596054]" />
                      <input
                        id="register-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={MIN_PASSWORD_LENGTH}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={e => {
                          setConfirmPassword(e.target.value);
                          setErrorMessage('');
                          clearAuthError();
                        }}
                        placeholder="Re-enter your password"
                        className="w-full rounded-xl border border-[#E5E9DF] bg-white py-2.5 pl-10 pr-10 text-sm text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:ring-2 focus:ring-[#A3CC68]/30 focus:outline-none transition-all"
                      />
                      <button
                        type="button"
                        aria-label={
                          showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                        }
                        onClick={() => setShowConfirmPassword(prev => !prev)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#596054] hover:text-[#242820] transition cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || isGoogleSubmitting}
                    className="mt-2 flex w-full items-center justify-between px-5 py-3 rounded-xl font-bold text-sm bg-[#A3CC68] hover:bg-[#93BE58] text-[#242820] shadow-sm border border-[#93BE58] transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <UserPlus className="h-4 w-4" />
                      <span>{isSubmitting ? 'Creating Account...' : 'Create Account'}</span>
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              )}

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                  <div className="w-full border-t border-[#E5E9DF]" />
                </div>
                <div className="relative flex justify-center text-[11px] font-bold uppercase tracking-wider">
                  <span className="bg-white px-3 text-[#596054]">OR</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSubmitting || isGoogleSubmitting}
                className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#E5E9DF] bg-white hover:bg-[#F1F3EB] hover:border-[#93BE58] text-[#242820] py-2.5 px-4 text-sm font-semibold shadow-2xs transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#A3CC68]/30 focus:border-[#4B7A2C]"
              >
                {isGoogleSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#4B7A2C]" aria-hidden="true" />
                ) : (
                  <svg
                    className="h-4 w-4 shrink-0"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                )}
                <span>
                  {isGoogleSubmitting ? 'Redirecting to Google...' : 'Continue with Google'}
                </span>
              </button>

              {isEmbeddedFrame && (
                <p className="mt-2.5 text-center text-[11px] leading-relaxed text-[#596054]">
                  In an embedded preview frame, open the app in a standalone browser tab if Google refuses to load inside the frame.
                </p>
              )}

              <p className="mt-5 text-center text-xs text-[#596054]">
                {authMode === 'signin' ? (
                  <>
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      disabled={isSubmitting || isGoogleSubmitting}
                      onClick={() => switchAuthMode('register')}
                      className="font-bold text-[#4B7A2C] hover:text-[#242820] underline underline-offset-2 cursor-pointer"
                    >
                      Create one
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      disabled={isSubmitting || isGoogleSubmitting}
                      onClick={() => switchAuthMode('signin')}
                      className="font-bold text-[#4B7A2C] hover:text-[#242820] underline underline-offset-2 cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </p>
            </>
          )}

          <div className="mt-8 pt-5 border-t border-[#E5E9DF] flex items-center justify-between text-[#596054] text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#4B7A2C]" />
              <span>Direct Verified Sign-In</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-[#596054]" />
              <span className="font-mono text-[11px]">Supabase Auth</span>
            </div>
          </div>
        </div>
      </div>

      {/* Password Reset Modal */}
      <Modal
        isOpen={isForgotPasswordOpen}
        onClose={() => setIsForgotPasswordOpen(false)}
        title="Reset Your Password"
        subtitle="Request a secure recovery link via Supabase Authentication"
        maxWidth="sm"
      >
        <form onSubmit={handleSendPasswordReset} className="space-y-4 text-xs">
          <p className="text-[#596054] leading-relaxed">
            Enter your registered email address. If your account exists, Supabase Auth will email a recovery link.
          </p>

          <div>
            <label
              htmlFor="reset-email-input"
              className="font-semibold text-[#242820] block mb-1"
            >
              Account Email Address
            </label>
            <input
              id="reset-email-input"
              type="email"
              required
              value={resetEmail}
              onChange={e => setResetEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-[#242820] placeholder-[#596054] focus:border-[#4B7A2C] focus:outline-none"
            />
          </div>

          {resetFeedback && (
            <div
              role="alert"
              className={`rounded-xl p-3 text-xs border ${
                resetFeedback.type === 'success'
                  ? 'bg-[#E8F0DE] border-[#80BD55]/40 text-[#242820]'
                  : 'bg-[#E97979]/15 border-[#E97979]/50 text-[#9B3333]'
              }`}
            >
              {resetFeedback.message}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsForgotPasswordOpen(false)}
              className="rounded-xl border border-[#E5E9DF] bg-[#E8F0DE] px-4 py-2 font-semibold text-[#242820] hover:bg-[#DCE8CE] cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={isSendingReset}
              className="rounded-xl bg-[#A3CC68] hover:bg-[#93BE58] px-4 py-2 font-bold text-[#242820] disabled:opacity-50 cursor-pointer"
            >
              {isSendingReset ? 'Sending...' : 'Send Reset Link'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
