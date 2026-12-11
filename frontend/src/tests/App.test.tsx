import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';

function renderApp(initialRoute = '/') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Frontend Phase 1 Shell & Auth Forms', () => {
  it('renders the application header and Phase 1 landing page', () => {
    renderApp('/');
    expect(
      screen.getByRole('heading', { name: /Incubyte Event Ticket Booking System/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Sign In/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: /Register/i })).toBeInTheDocument();
  });

  it('validates login form inputs on submit', async () => {
    const user = userEvent.setup();
    renderApp('/login');

    await user.click(screen.getByRole('button', { name: /Sign In/i }));
    expect(await screen.findByText(/Email is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/Password is required/i)).toBeInTheDocument();
  });

  it('validates register form inputs on submit', async () => {
    const user = userEvent.setup();
    renderApp('/register');

    await user.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(await screen.findByText(/Name is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/Email is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/Password must be at least 8 characters/i)).toBeInTheDocument();
  });
});
