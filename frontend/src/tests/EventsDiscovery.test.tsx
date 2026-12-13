import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as eventService from '../services/eventService';

function seedAuthenticatedUser() {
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
}

function renderEventsPage() {
  return render(
    <MemoryRouter initialEntries={['/events']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Task 3.1 — Event Discovery Dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays upcoming events, supports sorting, and shows inline event details', async () => {
    seedAuthenticatedUser();
    vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue([
      {
        id: 'e-1',
        eventCode: 'CONF-201',
        name: 'Distributed Systems Forum',
        venue: 'Hall A, Bengaluru',
        category: 'Technology',
        eventDate: '2027-06-10T10:00:00.000Z',
        ticketPrice: 300,
        availableSeats: 40,
      },
      {
        id: 'e-2',
        eventCode: 'MUS-102',
        name: 'Acoustic Night',
        venue: 'Blue Note, Mumbai',
        category: 'Music',
        eventDate: '2027-04-05T19:00:00.000Z',
        ticketPrice: 120,
        availableSeats: 0,
      },
    ]);

    const user = userEvent.setup();
    renderEventsPage();

    expect(await screen.findByText(/Distributed Systems Forum/i)).toBeInTheDocument();
    expect(screen.getByText(/Acoustic Night/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Sold out/i).length).toBeGreaterThanOrEqual(1);

    // Sort by price ascending
    await user.selectOptions(screen.getByLabelText(/Sort by/i), 'price-asc');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Acoustic Night');
    expect(rows[1]).toHaveTextContent('Distributed Systems Forum');

    // Open event details for Acoustic Night (sold out)
    const viewButtons = screen.getAllByRole('button', { name: /View details/i });
    await user.click(viewButtons[0]);

    const detailPanel = screen.getByRole('region', { name: /Event details/i });
    expect(detailPanel).toHaveTextContent('MUS-102');
    expect(detailPanel).toHaveTextContent('Blue Note, Mumbai');
    expect(detailPanel).toHaveTextContent(/Sold out/i);
  });

  it('searches events via GET /api/events/search and supports resetting filters', async () => {
    seedAuthenticatedUser();
    const upcomingSpy = vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue([
      {
        id: 'e-1',
        eventCode: 'CONF-201',
        name: 'Distributed Systems Forum',
        venue: 'Hall A, Bengaluru',
        category: 'Technology',
        eventDate: '2027-06-10T10:00:00.000Z',
        ticketPrice: 300,
        availableSeats: 40,
      },
    ]);
    const searchSpy = vi.spyOn(eventService, 'searchEvents').mockResolvedValue([
      {
        id: 'e-3',
        eventCode: 'JAZZ-01',
        name: 'Jazz Evening',
        venue: 'Pune Hall',
        category: 'Music',
        eventDate: '2027-05-01T18:00:00.000Z',
        ticketPrice: 90,
        availableSeats: 25,
      },
    ]);

    const user = userEvent.setup();
    renderEventsPage();

    expect(await screen.findByText(/Distributed Systems Forum/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Search title/i), 'Jazz');
    await user.type(screen.getByLabelText(/Category/i), 'Music');
    await user.type(screen.getByLabelText(/Max price/i), '150');
    await user.click(screen.getByRole('button', { name: /Search events/i }));

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith({
        name: 'Jazz',
        category: 'Music',
        maxPrice: 150,
      });
    });

    expect(await screen.findByText(/Jazz Evening/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await waitFor(() => {
      expect(upcomingSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('prevents invalid price range filter and displays error/empty states cleanly', async () => {
    seedAuthenticatedUser();
    vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue([]);
    const searchSpy = vi.spyOn(eventService, 'searchEvents');

    const user = userEvent.setup();
    renderEventsPage();

    expect(await screen.findByText(/No upcoming events scheduled/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Min price/i), '500');
    await user.type(screen.getByLabelText(/Max price/i), '100');
    await user.click(screen.getByRole('button', { name: /Search events/i }));

    expect(await screen.findByText(/Minimum price cannot exceed maximum price/i)).toBeInTheDocument();
    expect(searchSpy).not.toHaveBeenCalled();
  });

  it('marks past events returned by search as unavailable for booking', async () => {
    seedAuthenticatedUser();
    vi.spyOn(eventService, 'fetchUpcomingEvents').mockResolvedValue([]);
    vi.spyOn(eventService, 'searchEvents').mockResolvedValue([
      {
        id: 'e-past',
        eventCode: 'PAST-99',
        name: 'Archived Summit',
        venue: 'Old Hall',
        category: 'Technology',
        eventDate: '2020-01-10T10:00:00.000Z',
        ticketPrice: 50,
        availableSeats: 15,
      },
    ]);

    const user = userEvent.setup();
    renderEventsPage();

    await screen.findByText(/No upcoming events scheduled/i);
    await user.type(screen.getByLabelText(/Search title/i), 'Archived');
    await user.click(screen.getByRole('button', { name: /Search events/i }));

    expect(await screen.findByText(/Archived Summit/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Past event/i).length).toBeGreaterThanOrEqual(1);
  });
});
