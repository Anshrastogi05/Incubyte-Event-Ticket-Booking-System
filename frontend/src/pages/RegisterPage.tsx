import axios from 'axios';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { type RegisterPayload } from '../services/authService';

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterPayload>();

  const onSubmit = async (values: RegisterPayload) => {
    setServerError(null);
    try {
      await registerUser(values);
      navigate('/events');
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setServerError(error.response?.data?.error?.message ?? 'Unable to create account');
      } else {
        setServerError('Unable to create account');
      }
    }
  };

  return (
    <section className="mx-auto max-w-md">
      <div className="wf-panel">
        <h1>Create account</h1>
        <p className="mt-2 text-sm text-muted">
          Create an account to view upcoming events and manage tickets.
        </p>

        {serverError && (
          <p role="alert" className="mt-4 border-l-4 border-error bg-paper-2 p-3 text-sm text-error">
            {serverError}
          </p>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="reg-name" className="block text-sm font-medium text-ink">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              placeholder="Asha Rao"
              aria-required="true"
              aria-invalid={Boolean(errors.name)}
              aria-describedby="reg-name-msg"
              {...register('name', { required: 'Name is required' })}
              className="wf-input mt-1"
            />
            <p
              id="reg-name-msg"
              className={`wf-field-message ${errors.name ? 'wf-field-message--error' : ''}`}
            >
              {errors.name?.message ?? ''}
            </p>
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-ink">
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              aria-required="true"
              aria-invalid={Boolean(errors.email)}
              aria-describedby="reg-email-msg"
              {...register('email', { required: 'Email is required' })}
              className="wf-input mt-1"
            />
            <p
              id="reg-email-msg"
              className={`wf-field-message ${errors.email ? 'wf-field-message--error' : ''}`}
            >
              {errors.email?.message ?? ''}
            </p>
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-ink">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              aria-required="true"
              aria-invalid={Boolean(errors.password)}
              aria-describedby="reg-password-msg"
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
              id="reg-password-msg"
              className={`wf-field-message ${errors.password ? 'wf-field-message--error' : ''}`}
            >
              {errors.password?.message ?? 'Minimum 8 characters with uppercase, lowercase, and a digit.'}
            </p>
          </div>

          <button type="submit" disabled={isSubmitting} className="wf-btn wf-btn--primary w-full">
            {isSubmitting ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p className="mt-5 text-xs text-muted">
          Already registered?{' '}
          <Link to="/login" className="font-medium text-ink underline hover:text-accent">
            Sign in
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
