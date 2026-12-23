import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock, Mail, User, ArrowRight, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { captureEvent } from '../lib/observability';
import Logo from './Logo';
import './Auth.css';

function friendlyAuthError(err) {
  const raw = String(err?.message || '').trim();
  const normalized = raw.toLowerCase();
  if (
    !raw ||
    normalized.includes('failed to fetch') ||
    normalized.includes('load failed') ||
    normalized.includes('networkerror') ||
    normalized.includes('err_name_not_resolved') ||
    normalized.includes('fetch failed')
  ) {
    return 'Unable to reach the authentication service. Please check your connection or try again in a moment.';
  }
  return raw;
}

function readCallbackError() {
  if (typeof window === 'undefined') return '';
  const search = new URLSearchParams(window.location.search || '');
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
  const hashParams = new URLSearchParams(hash);
  const message =
    search.get('error_description') ||
    hashParams.get('error_description') ||
    search.get('error') ||
    hashParams.get('error');
  if (!message) return '';
  return message.replaceAll('+', ' ');
}

function authRedirectUrl() {
  return `${window.location.origin}/#workspace`;
}

export default function Auth({ initialMode = 'signin', recoveryMode = false, onRecoveryComplete }) {
  const [mode, setMode] = useState(recoveryMode ? 'recovery' : initialMode);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [error, setError] = useState(() => (!isSupabaseConfigured ? 'Authentication is not configured for this deployment. Contact support or set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' : readCallbackError()));
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (recoveryMode) setMode('recovery');
    else setMode(initialMode);
  }, [initialMode, recoveryMode]);

  useEffect(() => {
    if (!readCallbackError()) return;
    window.history.replaceState({}, '', `${window.location.pathname}#workspace`);
  }, []);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError(isSupabaseConfigured ? null : 'Authentication is not configured for this deployment. Contact support or set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    setMessage(null);
    setNeedsConfirmation(false);
    setShowPassword(false);
    if (nextMode === 'signin' || nextMode === 'signup') {
      const targetPath = nextMode === 'signup' ? '/signup' : '/login';
      if (['/login', '/signin', '/signup', '/register', '/reset-password', '/forgot-password'].includes(window.location.pathname)) {
        window.history.replaceState({}, '', targetPath);
      }
    }
  };

  const handleResendConfirmation = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || resending || !isSupabaseConfigured) return;
    setResending(true);
    setError(null);
    setMessage(null);
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: trimmedEmail,
        options: { emailRedirectTo: authRedirectUrl() },
      });
      if (resendError) throw resendError;
      setNeedsConfirmation(false);
      setMessage('A new confirmation email has been sent. Please check your inbox and spam folder.');
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setResending(false);
    }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    if (!isSupabaseConfigured) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    setNeedsConfirmation(false);
    const trimmedEmail = email.trim();

    try {
      if (mode === 'recovery') {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) throw updateError;
        setPassword('');
        setConfirmPassword('');
        setMessage('Your password has been updated.');
        onRecoveryComplete?.();
      } else if (mode === 'forgot') {
        captureEvent('auth_submitted', { mode: 'password_reset' });
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: authRedirectUrl(),
        });
        if (resetError) throw resetError;
        captureEvent('auth_completed', { mode: 'password_reset' });
        setMessage('If an account exists for that email, a password reset link is on its way.');
      } else if (mode === 'signin') {
        captureEvent('auth_submitted', { mode: 'sign_in' });
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) throw signInError;
        captureEvent('auth_completed', { mode: 'sign_in' });
      } else {
        captureEvent('auth_submitted', { mode: 'sign_up' });
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: authRedirectUrl(),
            data: { full_name: name.trim() },
          },
        });
        if (signUpError) throw signUpError;
        captureEvent('auth_completed', { mode: 'sign_up' });
        if (!data?.session) {
          setMessage('Check your email for the confirmation link!');
        }
      }
    } catch (err) {
      captureEvent('auth_failed', { mode: mode === 'signup' ? 'sign_up' : mode === 'forgot' ? 'password_reset' : 'sign_in' });
      const friendly = friendlyAuthError(err);
      if (mode === 'signin' && /email not confirmed/i.test(String(err?.message || ''))) {
        setNeedsConfirmation(true);
      }
      setError(friendly);
    } finally {
      setLoading(false);
    }
  };

  const title =
    mode === 'recovery' ? 'Set a new password'
      : mode === 'forgot' ? 'Reset your password'
        : mode === 'signup' ? 'Create your account'
          : 'Welcome back';

  const subtitle =
    mode === 'recovery' ? 'Choose a new password for your BizGuide workspace.'
      : mode === 'forgot' ? 'Enter your account email and we will send a reset link.'
        : mode === 'signup' ? 'Start with a document. Add business details when you need them.'
          : 'Sign in to continue your document workflow.';

  const submitLabel =
    mode === 'recovery' ? 'Update Password'
      : mode === 'forgot' ? 'Send Reset Link'
        : mode === 'signup' ? 'Create Account'
          : 'Sign In';

  return (
    <div className="auth-container">
      <section className="auth-story" aria-label="About BizGuide">
        <Logo size={48} showText tone="dark" />
        <div className="auth-story-copy">
          <span className="auth-eyebrow">Documents → evidence → action</span>
          <h1>Your next step starts with a clearer answer.</h1>
          <p>Understand business documents, inspect supporting evidence, and confirm practical next steps.</p>
          <a className="workflow-secondary" href="#demo">Explore the sample first ↗</a>
        </div>
        <div className="auth-trust-list" aria-label="Product safeguards">
          <span><CheckCircle2 size={17} /> Evidence-backed answers</span>
          <span><CheckCircle2 size={17} /> Business-scoped workspaces</span>
          <span><CheckCircle2 size={17} /> Clear evidence and coverage limits</span>
        </div>
        <p className="auth-disclaimer">Educational guidance only. Verify important legal and tax decisions with the original source and a qualified professional.</p>
      </section>

      <motion.div
        className="auth-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <div className="auth-header">
          <span className="auth-card-kicker">Your workspace</span>
          <h2 className="auth-title">{title}</h2>
          <p className="auth-subtitle">{subtitle}</p>
        </div>

        <form onSubmit={handleAuth} className="auth-form">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                key="error"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="auth-alert error"
                role="alert"
                aria-live="assertive"
              >
                <AlertCircle size={16} /> <span>{error}</span>
              </motion.div>
            )}
            {message && (
              <motion.div
                key="message"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="auth-alert success"
                role="status"
                aria-live="polite"
              >
                <CheckCircle2 size={16} /> <span>{message}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {mode === 'signup' && (
            <div className="form-group full">
              <label htmlFor="auth-name">Full Name</label>
              <div className="input-with-icon">
                <User size={18} className="input-icon" aria-hidden="true" />
                <input
                  type="text"
                  id="auth-name"
                  className="form-input with-icon"
                  placeholder="Rajesh Kumar"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          {mode !== 'recovery' && (
            <div className="form-group full">
              <label htmlFor="auth-email">Email Address</label>
              <div className="input-with-icon">
                <Mail size={18} className="input-icon" aria-hidden="true" />
                <input
                  type="email"
                  id="auth-email"
                  className="form-input with-icon"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          {mode !== 'forgot' && (
            <div className="form-group full">
              <div className="auth-label-row">
                <label htmlFor="auth-password">{mode === 'recovery' ? 'New Password' : 'Password'}</label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    className="auth-inline-link"
                    onClick={() => switchMode('forgot')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="auth-password"
                  className="form-input with-icon with-toggle"
                  placeholder="••••••••"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  minLength={mode === 'signin' ? undefined : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(current => !current)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {(mode === 'signup' || mode === 'recovery') && (
                <p className="auth-helper-text">At least 6 characters.</p>
              )}
            </div>
          )}

          {mode === 'recovery' && (
            <div className="form-group full">
              <label htmlFor="auth-confirm-password">Confirm New Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="auth-confirm-password"
                  className="form-input with-icon"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ y: 0 }}
            className="btn-primary auth-submit"
            type="submit"
            disabled={loading || !isSupabaseConfigured}
            aria-busy={loading}
          >
            {loading ? 'Processing...' : submitLabel}
            {!loading && <ArrowRight size={18} aria-hidden="true" />}
          </motion.button>

          {needsConfirmation && (
            <button
              type="button"
              className="auth-secondary-action"
              onClick={handleResendConfirmation}
              disabled={resending || !email.trim()}
            >
              {resending ? 'Sending confirmation...' : 'Resend confirmation email'}
            </button>
          )}
        </form>

        <div className="auth-footer">
          {mode === 'signin' && (
            <>
              {"Don't have an account? "}
              <button className="text-link" onClick={() => switchMode('signup')} type="button">
                Sign up
              </button>
            </>
          )}
          {mode === 'signup' && (
            <>
              {'Already have an account? '}
              <button className="text-link" onClick={() => switchMode('signin')} type="button">
                Sign in
              </button>
            </>
          )}
          {mode === 'forgot' && (
            <>
              {'Remembered your password? '}
              <button className="text-link" onClick={() => switchMode('signin')} type="button">
                Back to sign in
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
