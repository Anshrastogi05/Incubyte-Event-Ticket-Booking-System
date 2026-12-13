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
      description: 'Core architecture and distributed tracing sessions.',
      venue: 'Hall A, Bengaluru',
      category: 'Technology',
      eventDate: '2027-06-10T10:00:00.000Z',
      ticketPrice: 150,
      availableSeats: 40,
      bookedSeats: 10,
      confirmedTickets: 10,
      totalSeats: 50,
      occupancyPercentage: 20,
      isFeatured: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'ev-2',
      eventCode: 'JAZZ-009',
      name: 'Midnight Jazz Session',
      description: 'Live acoustic quintet performance.',
      venue: 'Blue Note, Mumbai',
      category: 'Music',
      eventDate: '2027-07-15T19:00:00.000Z',
      ticketPrice: 95,
      availableSeats: 0,
      bookedSeats: 30,
      confirmedTickets: 30,
      totalSeats: 30,
      occupancyPercentage: 100,
      isFeatured: false,
      createdAt: '2026-12-02T10:00:00.000Z',
    },
    {
      id: 'ev-3',
      eventCode: 'PAST-001',
      name: 'Legacy Monolith Retro',
      description: null,
      venue: 'Room 4, Pune',
      category: 'Architecture',
      eventDate: '2020-03-01T10:00:00.000Z',
      ticketPrice: 40,
      availableSeats: 12,
      bookedSeats: 8,
      confirmedTickets: 8,
      totalSeats: 20,
      occupancyPercentage: 40,
      isFeatured: false,
      createdAt: '2020-01-01T10:00:00.000Z',
    },
  ],
  recentActivity: [
    {
      id: 'act-1',
      actionType: 'BOOKING_CREATED',
      actorId: 'u-2',
      eventId: 'ev-1',
      bookingId: 'bk-1',
      summary: 'Booked 2 tickets for "Distributed Systems Forum".',
      createdAt: '2026-12-13T09:00:00.000Z',
    },
    {
      id: 'act-2',
      actionType: 'SEATS_ADDED',
      actorId: 'u-1',
      eventId: 'ev-2',
      bookingId: null,
      summary: 'Added 10 seats to "Midnight Jazz Session" (30 available).',
      createdAt: '2026-12-13T08:00:00.000Z',
    },
  ],
};

describe('Task 5.2 & Section 2/3 — Admin Dashboard Overview, Recent Activity & Filtering', () => {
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

  it('displays metrics, recent backend activity, occupancy columns, and search/status/date filtering', async () => {
    seedAccount('ADMIN', 'Chief Admin');
    vi.spyOn(adminService, 'getAdminOverview').mockResolvedValueOnce(sampleOverview);

    const user = userEvent.setup();
    renderAdmin('/admin');

    const overviewSection = await screen.findByLabelText(/Admin metrics overview/i);
    expect(within(overviewSection).getByText('Total events')).toBeInTheDocument();
    expect(within(overviewSection).getByText('Total tickets booked')).toBeInTheDocument();

    // Recent Activity shows real backend entries
    const activitySection = screen.getByLabelText(/Recent activity/i);
    expect(
      within(activitySection).getByText(/Booked 2 tickets for "Distributed Systems Forum"\./i),
    ).toBeInTheDocument();
    expect(
      within(activitySection).getByText(/Added 10 seats to "Midnight Jazz Session"/i),
    ).toBeInTheDocument();

    // Upcoming schedule timeline lists future events in ascending order and excludes past events
    const timelineSection = screen.getByLabelText(/Upcoming schedule timeline/i);
    expect(within(timelineSection).getByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(within(timelineSection).getByText('Midnight Jazz Session')).toBeInTheDocument();
    expect(within(timelineSection).queryByText('Legacy Monolith Retro')).not.toBeInTheDocument();

    // Event management table shows Booked seats, Occupancy %, Featured, Status
    const table = screen.getByRole('table');
    const row1 = within(table).getByText('Distributed Systems Forum').closest('tr')!;
    expect(within(row1).getByText('50')).toBeInTheDocument();
    expect(within(row1).getByText('40')).toBeInTheDocument();
    expect(within(row1).getByText('10')).toBeInTheDocument(); // bookedSeats
    expect(within(row1).getByText('20%')).toBeInTheDocument(); // occupancyPercentage
    expect(within(row1).getByText('Featured')).toBeInTheDocument();
    expect(within(row1).getByText('Upcoming')).toBeInTheDocument();

    // Status filter hides non-matching events
    await user.selectOptions(screen.getByLabelText(/Status filter/i), 'SOLD_OUT');
    expect(within(table).getByText('Midnight Jazz Session')).toBeInTheDocument();
    expect(within(table).queryByText('Distributed Systems Forum')).not.toBeInTheDocument();

    // Reset status filter + search by query
    await user.selectOptions(screen.getByLabelText(/Status filter/i), 'ALL');
    await user.type(screen.getByLabelText(/Search events/i), 'Forum');
    expect(within(table).getByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(within(table).queryByText('Midnight Jazz Session')).not.toBeInTheDocument();

    const forumRow = within(table).getByText('Distributed Systems Forum').closest('tr')!;
    await user.click(within(forumRow).getByRole('button', { name: /View details/i }));
    const details = await screen.findByLabelText(/Event details/i);
    expect(
      within(details).getByText(/Core architecture and distributed tracing sessions\./i),
    ).toBeInTheDocument();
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

    const table = await screen.findByRole('table');
    expect(within(table).getByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
