import axios from 'axios';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { resetPasswordRequest, type ResetPasswordPayload } from '../services/authService';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get('token') ?? '';
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordPayload>({
    defaultValues: {
      token: tokenFromUrl,
      password: '',
    },
  });

  const onSubmit = async (values: ResetPasswordPayload) => {
    setServerError(null);
    setConfirmation(null);
    try {
      const response = await resetPasswordRequest(values);
      setConfirmation(response.message);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setServerError(error.response?.data?.error?.message ?? 'Unable to reset password');
      } else {
        setServerError('Unable to reset password');
      }
    }
  };

  return (
    <section className="mx-auto max-w-md">
      <div className="wf-panel">
        <h1>Choose a new password</h1>
        <p className="mt-2 text-sm text-muted">
          Set a strong password to finish recovering your account.
        </p>

        {serverError && (
          <p role="alert" className="mt-4 border-l-4 border-error bg-paper-2 p-3 text-sm text-error">
            {serverError}
          </p>
        )}

        {confirmation && (
          <div role="status" className="mt-4 border-l-4 border-accent bg-paper-2 p-3 text-sm text-ink">
            <p>{confirmation}</p>
            <Link to="/login" className="mt-2 inline-block font-medium underline hover:text-accent">
              Sign in with your new password
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          {!tokenFromUrl && (
            <div>
              <label htmlFor="reset-token" className="block text-sm font-medium text-ink">
                Reset token
              </label>
              <input
                id="reset-token"
                type="text"
                aria-required="true"
                aria-invalid={Boolean(errors.token)}
                aria-describedby="reset-token-msg"
                {...register('token', { required: 'Reset token is required' })}
                className="wf-input mt-1"
              />
              <p
                id="reset-token-msg"
                className={`wf-field-message ${errors.token ? 'wf-field-message--error' : ''}`}
              >
                {errors.token?.message ?? ''}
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
              {errors.password?.message ?? 'Minimum 8 characters with uppercase, lowercase, and a digit.'}
            </p>
          </div>

          <button type="submit" disabled={isSubmitting} className="wf-btn wf-btn--primary w-full">
            {isSubmitting ? 'Updating...' : 'Update password'}
          </button>
        </form>
      </div>
    </section>
  );
}
