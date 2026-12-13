import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as bookingService from '../services/bookingService';

function seedUser(name = 'Asha Rao') {
  window.localStorage.setItem('auth_token', 'test-jwt');
  window.localStorage.setItem(
    'auth_user',
    JSON.stringify({ id: 'u-1', name, email: 'asha@example.com', role: 'USER' }),
  );
}

function renderBookings(initialPath = '/bookings') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const sampleBookings: bookingService.BookingWithEvent[] = [
  {
    id: 'bk-upcoming-1',
    userId: 'u-1',
    eventId: 'ev-1',
    tickets: 2,
    totalPrice: 300,
    bookingDate: '2027-01-20T12:00:00.000Z',
    status: 'CONFIRMED',
    event: {
      id: 'ev-1',
      eventCode: 'CONF-201',
      name: 'Distributed Systems Forum',
      venue: 'Hall A, Bengaluru',
      category: 'Technology',
      eventDate: '2027-06-10T10:00:00.000Z',
      ticketPrice: 150,
    },
  },
  {
    id: 'bk-past-2',
    userId: 'u-1',
    eventId: 'ev-2',
    tickets: 1,
    totalPrice: 85,
    bookingDate: '2020-01-01T10:00:00.000Z',
    status: 'CONFIRMED',
    event: {
      id: 'ev-2',
      eventCode: 'PAST-001',
      name: 'Legacy Monolith Retro',
      venue: 'Hall Z, Pune',
      category: 'Architecture',
      eventDate: '2020-03-01T10:00:00.000Z',
      ticketPrice: 85,
    },
  },
  {
    id: 'bk-cancelled-3',
    userId: 'u-1',
    eventId: 'ev-3',
    tickets: 3,
    totalPrice: 270,
    bookingDate: '2027-01-15T09:30:00.000Z',
    status: 'CANCELLED',
    event: {
      id: 'ev-3',
      eventCode: 'JAZZ-300',
      name: 'Winter Jazz Night',
      venue: 'Music Hall, Mumbai',
      category: 'Music',
      eventDate: '2027-08-22T19:00:00.000Z',
      ticketPrice: 90,
    },
  },
];

describe('Task 3.3 — My Bookings Page', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('requires authentication on /bookings and shows My Bookings link in navbar when signed in', async () => {
    const getSpy = vi.spyOn(bookingService, 'getMyBookings').mockResolvedValue([]);

    const { unmount } = renderBookings('/bookings');
    expect(screen.getByText(/Sign in required to view your bookings/i)).toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();
    unmount();

    seedUser();
    renderBookings('/');
    expect(screen.getByRole('link', { name: /My Bookings/i })).toHaveAttribute('href', '/bookings');
  });

  it('renders booking fields, disables cancel for past or cancelled bookings, asks confirmation, and refreshes after cancel', async () => {
    seedUser();
    const cancelledState: bookingService.BookingWithEvent[] = [
      { ...sampleBookings[0], status: 'CANCELLED' },
      sampleBookings[1],
      sampleBookings[2],
    ];
    const getSpy = vi
      .spyOn(bookingService, 'getMyBookings')
      .mockResolvedValueOnce(sampleBookings)
      .mockResolvedValueOnce(cancelledState);

    const cancelSpy = vi.spyOn(bookingService, 'cancelBooking').mockResolvedValueOnce({
      ...sampleBookings[0],
      status: 'CANCELLED',
    });

    const user = userEvent.setup();
    renderBookings('/bookings');

    expect(await screen.findByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(screen.getByText(/bk-upcoming-1/)).toBeInTheDocument();
    expect(screen.getByText(/Hall A, Bengaluru/)).toBeInTheDocument();
    expect(screen.getByText(/300\.00/)).toBeInTheDocument();
    expect(screen.getByText('Legacy Monolith Retro')).toBeInTheDocument();
    expect(screen.getByText('Winter Jazz Night')).toBeInTheDocument();

    // Upcoming CONFIRMED booking has enabled Cancel action and Book more ticket redirect link
    const upcomingCard = screen.getByTestId('booking-card-bk-upcoming-1');
    const upcomingCancelBtn = within(upcomingCard).getByRole('button', { name: /Cancel booking/i });
    expect(upcomingCancelBtn).toBeEnabled();
    expect(within(upcomingCard).getByRole('link', { name: /Book more ticket/i })).toHaveAttribute(
      'href',
      '/events?eventId=ev-1&bookMore=1',
    );

    // Past CONFIRMED booking cannot be cancelled
    const pastCard = screen.getByTestId('booking-card-bk-past-2');
    expect(within(pastCard).getByRole('button', { name: /Event started/i })).toBeDisabled();

    // Already CANCELLED booking cannot be cancelled
    const cancelledCard = screen.getByTestId('booking-card-bk-cancelled-3');
    expect(within(cancelledCard).getByRole('button', { name: /Already cancelled/i })).toBeDisabled();

    // Clicking Cancel asks for confirmation before calling API
    await user.click(upcomingCancelBtn);
    expect(cancelSpy).not.toHaveBeenCalled();
    expect(within(upcomingCard).getByText(/Restore .*2 tickets? back to event capacity\?/i)).toBeInTheDocument();

    // Keep booking dismisses confirmation without calling API
    await user.click(within(upcomingCard).getByRole('button', { name: /Keep booking/i }));
    expect(cancelSpy).not.toHaveBeenCalled();

    // Confirm cancellation calls API and refreshes list
    await user.click(within(upcomingCard).getByRole('button', { name: /Cancel booking/i }));
    await user.click(within(upcomingCard).getByRole('button', { name: /Confirm cancellation/i }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith('bk-upcoming-1');
    });
    expect(await screen.findByText(/Booking bk-upcoming-1 cancelled/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('shows empty state and handles cancellation error cleanly', async () => {
    seedUser();
    vi.spyOn(bookingService, 'getMyBookings').mockResolvedValueOnce([]);

    const { unmount } = renderBookings('/bookings');
    expect(await screen.findByText(/No bookings yet/i)).toBeInTheDocument();
    const browseLinks = screen.getAllByRole('link', { name: /Browse events/i });
    expect(browseLinks.length).toBeGreaterThanOrEqual(1);
    expect(browseLinks[0]).toHaveAttribute('href', '/events');
    unmount();

    vi.spyOn(bookingService, 'getMyBookings').mockResolvedValueOnce([sampleBookings[0]]);
    vi.spyOn(bookingService, 'cancelBooking').mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { error: { message: 'Event has already started' } } },
    });

    const user = userEvent.setup();
    renderBookings('/bookings');

    const card = await screen.findByTestId('booking-card-bk-upcoming-1');
    await user.click(within(card).getByRole('button', { name: /Cancel booking/i }));
    await user.click(within(card).getByRole('button', { name: /Confirm cancellation/i }));

    expect(await screen.findByText(/Event has already started/i)).toBeInTheDocument();
  });
});
