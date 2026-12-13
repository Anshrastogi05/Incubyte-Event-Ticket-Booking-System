import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as adminService from '../services/adminService';

function seedAccount(role: 'USER' | 'ADMIN', name = 'Admin User') {
  window.localStorage.setItem('auth_token', 'test-jwt');
  window.localStorage.setItem(
    'auth_user',
    JSON.stringify({ id: 'u-1', name, email: `${role.toLowerCase()}@example.com`, role }),
  );
}

function renderAdmin(initialPath = '/admin') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const sampleOverview: adminService.AdminOverviewResponse = {
  metrics: {
    totalEvents: 3,
    upcomingEvents: 2,
    totalBookings: 14,
    confirmedBookings: 10,
    cancelledBookings: 4,
    totalTicketsBooked: 24,
  },
  events: [
    {
      id: 'ev-1',
      eventCode: 'CONF-201',
      name: 'Distributed Systems Forum',
      venue: 'Hall A, Bengaluru',
      category: 'Technology',
      eventDate: '2027-06-10T10:00:00.000Z',
      ticketPrice: 150,
      availableSeats: 40,
      confirmedTickets: 10,
      totalSeats: 50,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'ev-2',
      eventCode: 'JAZZ-009',
      name: 'Midnight Jazz Session',
      venue: 'Blue Note, Mumbai',
      category: 'Music',
      eventDate: '2027-07-15T19:00:00.000Z',
      ticketPrice: 95,
      availableSeats: 0,
      confirmedTickets: 30,
      totalSeats: 30,
      createdAt: '2026-12-02T10:00:00.000Z',
    },
    {
      id: 'ev-3',
      eventCode: 'PAST-001',
      name: 'Legacy Monolith Retro',
      venue: 'Room 4, Pune',
      category: 'Architecture',
      eventDate: '2020-03-01T10:00:00.000Z',
      ticketPrice: 40,
      availableSeats: 12,
      confirmedTickets: 8,
      totalSeats: 20,
      createdAt: '2020-01-01T10:00:00.000Z',
    },
  ],
};

describe('Task 5.2 — Admin Dashboard Overview & Access Control', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('blocks unauthenticated and USER accounts from /admin and hides Admin nav link', () => {
    const overviewSpy = vi.spyOn(adminService, 'getAdminOverview').mockResolvedValue(sampleOverview);

    const { unmount } = renderAdmin('/admin');
    expect(screen.getByText(/Admin sign in required/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Admin$/i })).not.toBeInTheDocument();
    expect(overviewSpy).not.toHaveBeenCalled();
    unmount();

    seedAccount('USER', 'Asha Rao');
    const { unmount: unmountUser } = renderAdmin('/admin');
    expect(screen.getByText(/Admin access required/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Admin$/i })).not.toBeInTheDocument();
    expect(overviewSpy).not.toHaveBeenCalled();
    unmountUser();

    seedAccount('ADMIN', 'Chief Admin');
    renderAdmin('/');
    expect(screen.getByRole('link', { name: /^Admin$/i })).toHaveAttribute('href', '/admin');
  });

  it('displays backend overview metrics, event management table, statuses, and inline event details', async () => {
    seedAccount('ADMIN', 'Chief Admin');
    vi.spyOn(adminService, 'getAdminOverview').mockResolvedValueOnce(sampleOverview);

    const user = userEvent.setup();
    renderAdmin('/admin');

    const overviewSection = await screen.findByLabelText(/Admin metrics overview/i);
    expect(within(overviewSection).getByText('Total events')).toBeInTheDocument();
    expect(within(overviewSection).getByText('3')).toBeInTheDocument();
    expect(within(overviewSection).getByText('Upcoming events')).toBeInTheDocument();
    expect(within(overviewSection).getByText('2')).toBeInTheDocument();
    expect(within(overviewSection).getByText('Total bookings')).toBeInTheDocument();
    expect(within(overviewSection).getByText('14')).toBeInTheDocument();
    expect(within(overviewSection).getByText('Confirmed bookings')).toBeInTheDocument();
    expect(within(overviewSection).getByText('10')).toBeInTheDocument();
    expect(within(overviewSection).getByText('Cancelled bookings')).toBeInTheDocument();
    expect(within(overviewSection).getByText('4')).toBeInTheDocument();
    expect(within(overviewSection).getByText('Total tickets booked')).toBeInTheDocument();
    expect(within(overviewSection).getByText('24')).toBeInTheDocument();

    const table = screen.getByRole('table');
    expect(within(table).getByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(within(table).getByText('Midnight Jazz Session')).toBeInTheDocument();
    expect(within(table).getByText('Legacy Monolith Retro')).toBeInTheDocument();

    const row1 = within(table).getByText('Distributed Systems Forum').closest('tr')!;
    expect(within(row1).getByText('50')).toBeInTheDocument();
    expect(within(row1).getByText('40')).toBeInTheDocument();
    expect(within(row1).getByText('Upcoming')).toBeInTheDocument();

    const row2 = within(table).getByText('Midnight Jazz Session').closest('tr')!;
    expect(within(row2).getByText('Sold out')).toBeInTheDocument();

    const row3 = within(table).getByText('Legacy Monolith Retro').closest('tr')!;
    expect(within(row3).getByText('Past')).toBeInTheDocument();

    await user.click(within(row1).getByRole('button', { name: /View details/i }));
    const details = await screen.findByLabelText(/Event details/i);
    expect(within(details).getByText('CONF-201, Technology')).toBeInTheDocument();
    expect(within(details).getByText(/Confirmed tickets/i)).toBeInTheDocument();
  });

  it('displays error banner and retries loading admin overview', async () => {
    seedAccount('ADMIN', 'Chief Admin');
    const spy = vi
      .spyOn(adminService, 'getAdminOverview')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(sampleOverview);

    const user = userEvent.setup();
    renderAdmin('/admin');

    expect(await screen.findByText(/Could not load admin dashboard/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
