import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as authService from '../services/authService';
import * as eventService from '../services/eventService';

function renderApp(initialRoute = '/') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Frontend Application', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders clean landing page and navigation without health check or phase labels', () => {
    renderApp('/');

    expect(
      screen.getByRole('heading', { name: /Live events, clear seating/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Incubyte Events home' })).toBeInTheDocument();
    expect(screen.getAllByTestId('brand-logo')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Events' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: /Sign in/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: /Register|Create account/i }).length).toBeGreaterThanOrEqual(1);

    expect(screen.queryByText(/API online/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/API unavailable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Service status/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Phase 1/i)).not.toBeInTheDocument();
  });

  it('shows public upcoming schedule on /events when unauthenticated and opens Login/Register dialog on booking attempt', async () => {
    const eventsSpy = vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue([
      {
        id: 'e-pub-1',
        eventCode: 'CONF-101',
        name: 'Systems Architecture Forum',
        venue: 'Hall B, Bengaluru',
        category: 'Engineering',
        eventDate: '2027-03-14T10:00:00.000Z',
        ticketPrice: 499,
        availableSeats: 120,
      },
    ]);

    const user = userEvent.setup();
    renderApp('/events');

    expect(screen.getByRole('heading', { name: /Events schedule/i })).toBeInTheDocument();
    expect(await screen.findByText(/Systems Architecture Forum/i)).toBeInTheDocument();
    expect(eventsSpy).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /View details/i }));
    await user.click(screen.getByRole('button', { name: /Book tickets/i }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/Sign in or register/i);
    expect(dialog.querySelector('a[href="/login"]')).toBeTruthy();
    expect(dialog.querySelector('a[href="/register"]')).toBeTruthy();
  });

  it('renders upcoming events inside /events when authenticated', async () => {
    window.localStorage.setItem('auth_token', 'test-jwt-token');
    window.localStorage.setItem(
      'auth_user',
      JSON.stringify({
        id: 'u-1',
        name: 'Asha Rao',
        email: 'asha@example.com',
        role: 'USER',
        createdAt: new Date().toISOString(),
      }),
    );

    vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue([
      {
        id: 'e-1',
        eventCode: 'CONF-101',
        name: 'Systems Architecture Forum',
        venue: 'Hall B, Bengaluru',
        category: 'Engineering',
        eventDate: '2027-03-14T10:00:00.000Z',
        ticketPrice: 499,
        availableSeats: 120,
      },
    ]);

    renderApp('/events');

    await waitFor(() => {
      expect(screen.getByText(/Systems Architecture Forum/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/CONF-101/i)).toBeInTheDocument();
    expect(screen.getByText(/Hall B, Bengaluru/i)).toBeInTheDocument();
  });

  it('includes Forgot password link on /login and validates login inputs', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    const forgotLink = screen.getByRole('link', { name: /Forgot password\?/i });
    expect(forgotLink).toHaveAttribute('href', '/forgot-password');

    await user.click(screen.getByRole('button', { name: /Sign in/i }));
    expect(await screen.findByText(/Email is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/Password is required/i)).toBeInTheDocument();
  });

  it('navigates from Forgot Password to the Password Change page on email submit', async () => {
    const forgotSpy = vi
      .spyOn(authService, 'forgotPasswordRequest')
      .mockResolvedValue({
        message: 'If an account with that email exists, a password reset link has been generated.',
        resetToken: 'dev-reset-token-123',
      });

    const user = userEvent.setup();
    renderApp('/forgot-password');

    await user.click(screen.getByRole('button', { name: /Send reset link/i }));
    expect(await screen.findByText(/Email is required/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Email address/i), 'asha@example.com');
    await user.click(screen.getByRole('button', { name: /Send reset link/i }));

    await waitFor(() => {
      expect(forgotSpy).toHaveBeenCalledWith({ email: 'asha@example.com' });
    });

    expect(
      await screen.findByRole('heading', { name: /Password Change/i }),
    ).toBeInTheDocument();
  });

  it('validates and submits Password Change without a reset token and redirects to Sign in', async () => {
    const resetSpy = vi
      .spyOn(authService, 'resetPasswordRequest')
      .mockResolvedValue({ message: 'Password has been reset successfully.' });

    const user = userEvent.setup();
    renderApp('/reset-password');

    expect(
      screen.getByRole('heading', { name: /Password Change/i }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Reset token/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/Email address/i), 'asha@example.com');
    await user.type(screen.getByLabelText(/^New password$/i), 'NewPassword1!');
    await user.type(screen.getByLabelText(/Confirm password/i), 'Different1!');
    await user.click(screen.getByRole('button', { name: /Change password/i }));

    expect(await screen.findByText(/Passwords do not match/i)).toBeInTheDocument();
    expect(resetSpy).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/Confirm password/i));
    await user.type(screen.getByLabelText(/Confirm password/i), 'NewPassword1!');
    await user.click(screen.getByRole('button', { name: /Change password/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith({
        email: 'asha@example.com',
        password: 'NewPassword1!',
      });
    });

    expect(await screen.findByRole('heading', { name: /Sign in/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Password changed successfully\. Sign in with your new password\./i),
    ).toBeInTheDocument();
  });

  it('validates registration form inputs on submit', async () => {
    const user = userEvent.setup();
    renderApp('/register');

    await user.click(screen.getByRole('button', { name: /Create account/i }));
    expect(await screen.findByText(/Name is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/Email is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/Password must be at least 8 characters/i)).toBeInTheDocument();
  });

  it('registers a new account, persists session on /events, and clears session on Sign out', async () => {
    const regSpy = vi.spyOn(authService, 'registerRequest').mockResolvedValueOnce({
      user: {
        id: 'u-reg-1',
        name: 'Vikram Nair',
        email: 'vikram@example.com',
        role: 'USER',
        createdAt: new Date().toISOString(),
      },
      token: 'reg-jwt-token',
    });
    vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue([]);

    const user = userEvent.setup();
    renderApp('/register');

    await user.type(screen.getByLabelText(/Full name/i), 'Vikram Nair');
    await user.type(screen.getByLabelText(/Email address/i), 'vikram@example.com');
    await user.type(screen.getByLabelText(/^Password$/i), 'StrongPass1!');
    await user.click(screen.getByRole('button', { name: /Create account/i }));

    await waitFor(() => {
      expect(regSpy).toHaveBeenCalledWith({
        name: 'Vikram Nair',
        email: 'vikram@example.com',
        password: 'StrongPass1!',
      });
    });

    expect(await screen.findByRole('heading', { name: /Events schedule/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('auth_token')).toBe('reg-jwt-token');

    await user.click(screen.getByRole('button', { name: /Sign out/i }));
    expect(window.localStorage.getItem('auth_token')).toBeNull();
    expect(window.localStorage.getItem('auth_user')).toBeNull();
  });
});
