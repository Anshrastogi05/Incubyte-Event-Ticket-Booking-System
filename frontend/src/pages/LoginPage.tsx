import axios from 'axios';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { type LoginPayload } from '../services/authService';

interface LoginLocationState {
  notice?: string;
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as LoginLocationState | null) ?? null;
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginPayload>();

  const onSubmit = async (values: LoginPayload) => {
    setServerError(null);
    try {
      await login(values);
      navigate('/events');
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setServerError(error.response?.data?.error?.message ?? 'Unable to sign in');
      } else {
        setServerError('Unable to sign in');
      }
    }
  };

  return (
    <section className="mx-auto max-w-md">
      <div className="wf-panel">
        <h1>Sign in</h1>
        <p className="mt-2 text-sm text-muted">
          Enter your email and password to access upcoming events.
        </p>

        {locationState?.notice && !serverError && (
          <p role="status" className="mt-4 border-l-4 border-accent bg-paper-2 p-3 text-sm text-ink">
            {locationState.notice}
          </p>
        )}

        {serverError && (
          <p role="alert" className="mt-4 border-l-4 border-error bg-paper-2 p-3 text-sm text-error">
            {serverError}
          </p>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-ink">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              aria-required="true"
              aria-invalid={Boolean(errors.email)}
              aria-describedby="login-email-msg"
              {...register('email', { required: 'Email is required' })}
              className="wf-input mt-1"
            />
            <p
              id="login-email-msg"
              className={`wf-field-message ${errors.email ? 'wf-field-message--error' : ''}`}
            >
              {errors.email?.message ?? ''}
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="login-password" className="block text-sm font-medium text-ink">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-ink underline hover:text-accent"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              aria-required="true"
              aria-invalid={Boolean(errors.password)}
              aria-describedby="login-password-msg"
              {...register('password', { required: 'Password is required' })}
              className="wf-input mt-1"
            />
            <p
              id="login-password-msg"
              className={`wf-field-message ${errors.password ? 'wf-field-message--error' : ''}`}
            >
              {errors.password?.message ?? ''}
            </p>
          </div>

          <button type="submit" disabled={isSubmitting} className="wf-btn wf-btn--primary w-full">
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 text-xs text-muted">
          New here?{' '}
          <Link to="/register" className="font-medium text-ink underline hover:text-accent">
            Create an account
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
