import axios from 'axios';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { resetPasswordRequest } from '../services/authService';

interface ResetLocationState {
  email?: string;
  notice?: string;
}

interface ResetFormValues {
  email: string;
  password: string;
  confirmPassword: string;
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = (location.state as ResetLocationState | null) ?? null;
  const tokenFromUrl = searchParams.get('token') ?? '';
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormValues>({
    defaultValues: {
      email: locationState?.email ?? '',
      password: '',
      confirmPassword: '',
    },
  });

  const passwordValue = watch('password');

  const onSubmit = async (values: ResetFormValues) => {
    setServerError(null);
    try {
      await resetPasswordRequest(
        tokenFromUrl
          ? { token: tokenFromUrl, password: values.password }
          : { email: values.email.trim(), password: values.password },
      );
      navigate('/login', {
        state: {
          notice: 'Password changed successfully. Sign in with your new password.',
        },
      });
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setServerError(error.response?.data?.error?.message ?? 'Unable to change password');
      } else {
        setServerError('Unable to change password');
      }
    }
  };

  return (
    <section className="mx-auto max-w-md">
      <div className="wf-panel">
        <h1>Password Change</h1>
        <p className="mt-2 text-sm text-muted">
          {locationState?.email
            ? `Set a new password for ${locationState.email}.`
            : 'Enter a new strong password for your account.'}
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
          {!tokenFromUrl && (
            <div>
              <label htmlFor="reset-email" className="block text-sm font-medium text-ink">
                Email address
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                aria-required="true"
                aria-invalid={Boolean(errors.email)}
                aria-describedby="reset-email-msg"
                {...register('email', {
                  required: 'Email is required',
                  pattern: {
                    value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                    message: 'Enter a valid email address',
                  },
                })}
                className="wf-input mt-1"
              />
              <p
                id="reset-email-msg"
                className={`wf-field-message ${errors.email ? 'wf-field-message--error' : ''}`}
              >
                {errors.email?.message ?? ''}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="reset-password" className="block text-sm font-medium text-ink">
              New password
            </label>
            <input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              aria-required="true"
              aria-invalid={Boolean(errors.password)}
              aria-describedby="reset-password-msg"
              {...register('password', {
                required: 'Password must be at least 8 characters',
                minLength: {
                  value: 8,
                  message: 'Password must be at least 8 characters',
                },
              })}
              className="wf-input mt-1"
            />
            <p
              id="reset-password-msg"
              className={`wf-field-message ${errors.password ? 'wf-field-message--error' : ''}`}
            >
              {errors.password?.message ??
                'Minimum 8 characters with uppercase, lowercase, and a digit.'}
            </p>
          </div>

          <div>
            <label htmlFor="reset-confirm-password" className="block text-sm font-medium text-ink">
              Confirm password
            </label>
            <input
              id="reset-confirm-password"
              type="password"
              autoComplete="new-password"
              aria-required="true"
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby="reset-confirm-msg"
              {...register('confirmPassword', {
                required: 'Confirm password is required',
                validate: (value) => value === passwordValue || 'Passwords do not match',
              })}
              className="wf-input mt-1"
            />
            <p
              id="reset-confirm-msg"
              className={`wf-field-message ${errors.confirmPassword ? 'wf-field-message--error' : ''}`}
            >
              {errors.confirmPassword?.message ?? ''}
            </p>
          </div>

          <button type="submit" disabled={isSubmitting} className="wf-btn wf-btn--primary w-full">
            {isSubmitting ? 'Saving...' : 'Change password'}
          </button>
        </form>

        <p className="mt-5 text-xs text-muted">
          Back to{' '}
          <Link to="/login" className="font-medium text-ink underline hover:text-accent">
            Sign in
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
