import axios from 'axios';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { forgotPasswordRequest, type ForgotPasswordPayload } from '../services/authService';

export function ForgotPasswordPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordPayload>();

  const onSubmit = async (values: ForgotPasswordPayload) => {
    setServerError(null);
    setConfirmation(null);
    try {
      const response = await forgotPasswordRequest(values);
      setConfirmation(response.message);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setServerError(error.response?.data?.error?.message ?? 'Unable to process request');
      } else {
        setServerError('Unable to process request');
      }
    }
  };

  return (
    <section className="mx-auto max-w-md">
      <div className="wf-panel">
        <h1>Reset your password</h1>
        <p className="mt-2 text-sm text-muted">
          Enter the email address for your account to generate a reset link.
        </p>

        {serverError && (
          <p role="alert" className="mt-4 border-l-4 border-error bg-paper-2 p-3 text-sm text-error">
            {serverError}
          </p>
        )}

        {confirmation && (
          <p
            role="status"
            className="mt-4 border-l-4 border-accent bg-paper-2 p-3 text-sm text-ink"
          >
            {confirmation}
          </p>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="forgot-email" className="block text-sm font-medium text-ink">
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              aria-required="true"
              aria-invalid={Boolean(errors.email)}
              aria-describedby="forgot-email-msg"
              {...register('email', { required: 'Email is required' })}
              className="wf-input mt-1"
            />
            <p
              id="forgot-email-msg"
              className={`wf-field-message ${errors.email ? 'wf-field-message--error' : ''}`}
            >
              {errors.email?.message ?? ''}
            </p>
          </div>

          <button type="submit" disabled={isSubmitting} className="wf-btn wf-btn--primary w-full">
            {isSubmitting ? 'Sending...' : 'Send reset link'}
          </button>
        </form>

        <p className="mt-5 text-xs text-muted">
          Remembered your password?{' '}
          <Link to="/login" className="font-medium text-ink underline hover:text-accent">
            Return to sign in
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
