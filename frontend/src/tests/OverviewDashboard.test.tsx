import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as bookingService from '../services/bookingService';
import * as eventService from '../services/eventService';

function seedUser(role: 'USER' | 'ADMIN' = 'USER') {
  window.localStorage.setItem('auth_token', 'test-jwt');
  window.localStorage.setItem(
    'auth_user',
    JSON.stringify({ id: 'u-1', name: 'Asha Rao', email: 'asha@example.com', role }),
  );
}

function renderOverview() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const sampleEvents: eventService.EventSummary[] = [
  {
    id: 'ev-1',
    eventCode: 'CONF-201',
    name: 'Distributed Systems Forum',
    venue: 'Hall A, Bengaluru',
    category: 'Technology',
    eventDate: '2027-06-10T10:00:00.000Z',
    ticketPrice: 150,
    availableSeats: 6,
  },
  {
    id: 'ev-2',
    eventCode: 'JAZZ-300',
    name: 'Midnight Jazz Session',
    venue: 'Music Hall, Mumbai',
    category: 'Music',
    eventDate: '2027-08-22T19:00:00.000Z',
    ticketPrice: 90,
    availableSeats: 45,
  },
  {
    id: 'ev-3',
    eventCode: 'WORK-400',
    name: 'Sold Out Systems Workshop',
    venue: 'Studio B, Pune',
    category: 'Workshop',
    eventDate: '2027-09-05T14:00:00.000Z',
    ticketPrice: 75,
    availableSeats: 0,
  },
];

describe('Overview Dashboard — Live Schedule, Multi-Star & Direct Reserve', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('displays public upcoming schedule when signed out and opens Login/Register dialog on Reserve seats', async () => {
    const spy = vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue(sampleEvents);
    const user = userEvent.setup();
    renderOverview();

    expect(screen.getByText(/Live clock/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(1);
    });

    const spotlight = await screen.findByLabelText(/Star event spotlight/i);
    await user.click(within(spotlight).getByRole('button', { name: /Reserve seats/i }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/Sign in or register/i);
    expect(within(dialog).getByRole('link', { name: /Sign in/i })).toHaveAttribute('href', '/login');
    expect(within(dialog).getByRole('link', { name: /Register/i })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  it('allows starring multiple events on Overview and navigates directly to booking that event on Reserve seats', async () => {
    seedUser();
    const spy = vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue(sampleEvents);
    vi.spyOn(bookingService, 'getMyBookings').mockResolvedValue([]);

    const user = userEvent.setup();
    renderOverview();

    const ledger = await screen.findByLabelText(/Live schedule metrics/i);
    const upcomingCard = within(ledger).getByText('Upcoming events').parentElement as HTMLElement;
    expect(within(upcomingCard).getByText('3')).toBeInTheDocument();
    expect(within(ledger).getByText('Total open seats')).toBeInTheDocument();
    expect(within(ledger).getByText('51')).toBeInTheDocument();

    // Default spotlight shows soonest bookable event before any star is selected
    const spotlight = screen.getByLabelText(/Star event spotlight/i);
    expect(within(spotlight).getByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(within(spotlight).getByText(/Featured next event/i)).toBeInTheDocument();

    const schedule = screen.getByLabelText(/Real-time upcoming schedule/i);

    // Star BOTH ev-1 and ev-2
    const row1 = within(schedule).getByTestId('schedule-row-ev-1');
    const row2 = within(schedule).getByTestId('schedule-row-ev-2');
    await user.click(within(row1).getByRole('button', { name: /Star event/i }));
    await user.click(within(row2).getByRole('button', { name: /Star event/i }));

    // Both starred events appear simultaneously in the spotlight section
    expect(within(spotlight).getByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(within(spotlight).getByText('Midnight Jazz Session')).toBeInTheDocument();
    expect(within(spotlight).getByText(/Starred events \(2\)/i)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('starred_events_u-1') ?? '[]')).toEqual([
      'ev-1',
      'ev-2',
    ]);

    // Category filter and sync still work
    await user.click(within(schedule).getByRole('button', { name: 'Workshop' }));
    expect(within(schedule).getByText('Sold Out Systems Workshop')).toBeInTheDocument();
    expect(within(schedule).queryByText('Distributed Systems Forum')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sync schedule/i }));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(2);
    });

    // Clicking Reserve seats on Midnight Jazz Session jumps directly to /events booking UI for ev-2
    const jazzSpotlightItem = within(spotlight).getByTestId('spotlight-event-ev-2');
    const reserveLink = within(jazzSpotlightItem).getByRole('link', { name: /Reserve seats/i });
    expect(reserveLink).toHaveAttribute('href', '/events?eventId=ev-2');

    await user.click(reserveLink);

    // Lands directly on EventsPage with Midnight Jazz Session EventDetailsPanel + BookingForm open
    expect(await screen.findByRole('heading', { name: /Events schedule/i })).toBeInTheDocument();
    const details = await screen.findByLabelText(/Event details/i);
    expect(within(details).getByText('Midnight Jazz Session')).toBeInTheDocument();
    expect(within(details).getByLabelText(/Number of tickets/i)).toBeInTheDocument();
    expect(within(details).getByRole('button', { name: /Confirm booking/i })).toBeInTheDocument();
  });
});
