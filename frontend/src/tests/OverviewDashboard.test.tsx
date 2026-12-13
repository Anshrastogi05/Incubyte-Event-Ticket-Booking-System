import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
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

describe('Overview Dashboard — Live Schedule, Countdown & Star Event', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('displays real-time clock without calling authenticated events API when signed out', () => {
    const spy = vi.spyOn(eventService, 'fetchUpcomingEvents');
    renderOverview();

    expect(screen.getByText(/Live clock/i)).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows live summary ledger, spotlight countdown, category filters, and lets users star an event', async () => {
    seedUser();
    const spy = vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue(sampleEvents);

    const user = userEvent.setup();
    renderOverview();

    const ledger = await screen.findByLabelText(/Live schedule metrics/i);
    const upcomingCard = within(ledger).getByText('Upcoming events').parentElement as HTMLElement;
    expect(within(upcomingCard).getByText('3')).toBeInTheDocument();
    expect(within(ledger).getByText('Total open seats')).toBeInTheDocument();
    expect(within(ledger).getByText('51')).toBeInTheDocument();

    const spotlight = screen.getByLabelText(/Star event spotlight/i);
    expect(within(spotlight).getByText('Distributed Systems Forum')).toBeInTheDocument();
    expect(within(spotlight).getByText(/Countdown/i)).toBeInTheDocument();
    expect(within(spotlight).getByText(/Filling fast/i)).toBeInTheDocument();

    const schedule = screen.getByLabelText(/Real-time upcoming schedule/i);
    const jazzRow = within(schedule).getByTestId('schedule-row-ev-2');
    const starJazzBtn = within(jazzRow).getByRole('button', { name: /Star event/i });
    await user.click(starJazzBtn);

    expect(within(spotlight).getByText('Midnight Jazz Session')).toBeInTheDocument();
    expect(within(spotlight).getByText(/Starred event/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('starred_event_u-1')).toBe('ev-2');

    await user.click(within(schedule).getByRole('button', { name: 'Workshop' }));
    expect(within(schedule).getByText('Sold Out Systems Workshop')).toBeInTheDocument();
    expect(within(schedule).queryByText('Distributed Systems Forum')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sync schedule/i }));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(2);
    });
  });
});
