import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as adminService from '../services/adminService';

function seedAdmin() {
  window.localStorage.setItem('auth_token', 'admin-jwt');
  window.localStorage.setItem(
    'auth_user',
    JSON.stringify({ id: 'a-1', name: 'Chief Admin', email: 'admin@example.com', role: 'ADMIN' }),
  );
}

function renderAdmin() {
  return render(
    <MemoryRouter initialEntries={['/admin']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const initialEvent: adminService.AdminEventOverview = {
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
};

const emptyOverview: adminService.AdminOverviewResponse = {
  metrics: {
    totalEvents: 1,
    upcomingEvents: 1,
    totalBookings: 1,
    confirmedBookings: 1,
    cancelledBookings: 0,
    totalTicketsBooked: 10,
  },
  events: [initialEvent],
};

describe('Task 5.3 — Admin Event Management Actions', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('validates and creates an event and refreshes the dashboard', async () => {
    seedAdmin();
    const overviewSpy = vi
      .spyOn(adminService, 'getAdminOverview')
      .mockResolvedValueOnce(emptyOverview)
      .mockResolvedValueOnce({
        metrics: { ...emptyOverview.metrics, totalEvents: 2, upcomingEvents: 2 },
        events: [
          initialEvent,
          {
            id: 'ev-2',
            eventCode: 'NEW-101',
            name: 'TypeScript Conf',
            venue: 'Hall B, Pune',
            category: 'Engineering',
            eventDate: '2028-01-15T09:30:00.000Z',
            ticketPrice: 125,
            availableSeats: 60,
            confirmedTickets: 0,
            totalSeats: 60,
          },
        ],
      });

    const createSpy = vi.spyOn(adminService, 'createAdminEvent').mockResolvedValueOnce({
      id: 'ev-2',
      eventCode: 'NEW-101',
      name: 'TypeScript Conf',
      venue: 'Hall B, Pune',
      category: 'Engineering',
      eventDate: '2028-01-15T09:30:00.000Z',
      ticketPrice: 125,
      availableSeats: 60,
    });

    const user = userEvent.setup();
    renderAdmin();

    await screen.findByText('Distributed Systems Forum');
    await user.click(screen.getByRole('button', { name: /Create event/i }));

    await user.click(screen.getByRole('button', { name: /Save event/i }));
    expect(await screen.findByText(/Event code is required/i)).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Event code/i), 'NEW-101');
    await user.type(screen.getByLabelText(/Event title/i), 'TypeScript Conf');
    await user.type(screen.getByLabelText(/Venue/i), 'Hall B, Pune');
    await user.type(screen.getByLabelText(/Category/i), 'Engineering');
    await user.type(screen.getByLabelText(/Event date/i), '2028-01-15T09:30');
    await user.clear(screen.getByLabelText(/Ticket price/i));
    await user.type(screen.getByLabelText(/Ticket price/i), '125');
    await user.clear(screen.getByLabelText(/Available seats/i));
    await user.type(screen.getByLabelText(/Available seats/i), '60');

    await user.click(screen.getByRole('button', { name: /Save event/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          eventCode: 'NEW-101',
          name: 'TypeScript Conf',
          venue: 'Hall B, Pune',
          category: 'Engineering',
          ticketPrice: 125,
          availableSeats: 60,
        }),
      );
    });
    expect(await screen.findByText(/Created event TypeScript Conf/i)).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('TypeScript Conf')).toBeInTheDocument();
    expect(overviewSpy).toHaveBeenCalledTimes(2);
  });

  it('edits an event, adds seats, and requires confirmation before deleting with 409 conflict handling', async () => {
    seedAdmin();
    const overviewSpy = vi
      .spyOn(adminService, 'getAdminOverview')
      .mockResolvedValueOnce(emptyOverview)
      .mockResolvedValueOnce({
        ...emptyOverview,
        events: [{ ...initialEvent, name: 'Distributed Systems Forum v2' }],
      })
      .mockResolvedValueOnce({
        ...emptyOverview,
        events: [
          {
            ...initialEvent,
            name: 'Distributed Systems Forum v2',
            availableSeats: 55,
            totalSeats: 65,
          },
        ],
      });

    const updateSpy = vi.spyOn(adminService, 'updateAdminEvent').mockResolvedValueOnce({
      ...initialEvent,
      name: 'Distributed Systems Forum v2',
    });
    const addSeatsSpy = vi.spyOn(adminService, 'addAdminEventSeats').mockResolvedValueOnce({
      ...initialEvent,
      name: 'Distributed Systems Forum v2',
      availableSeats: 55,
    });
    const deleteSpy = vi.spyOn(adminService, 'deleteAdminEvent').mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { error: { message: 'Cannot delete event with existing bookings' } } },
    });

    const user = userEvent.setup();
    renderAdmin();

    const row = (await screen.findByText('Distributed Systems Forum')).closest('tr')!;

    await user.click(within(row).getByRole('button', { name: /^Edit$/i }));
    const titleInput = screen.getByLabelText(/Event title/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Distributed Systems Forum v2');
    await user.click(screen.getByRole('button', { name: /Update event/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'ev-1',
        expect.objectContaining({ name: 'Distributed Systems Forum v2' }),
      );
    });
    expect(await screen.findByText('Distributed Systems Forum v2')).toBeInTheDocument();

    const updatedRow = screen.getByText('Distributed Systems Forum v2').closest('tr')!;
    await user.click(within(updatedRow).getByRole('button', { name: /Add seats/i }));
    const seatsInput = screen.getByLabelText(/Seats to add/i);
    await user.clear(seatsInput);
    await user.type(seatsInput, '15');
    await user.click(screen.getByRole('button', { name: /Confirm seats/i }));

    await waitFor(() => {
      expect(addSeatsSpy).toHaveBeenCalledWith('ev-1', 15);
    });
    expect(await screen.findByText('65')).toBeInTheDocument();

    const latestRow = screen.getByText('Distributed Systems Forum v2').closest('tr')!;
    await user.click(within(latestRow).getByRole('button', { name: /^Delete$/i }));
    expect(deleteSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Confirm delete/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('ev-1');
    });
    expect(await screen.findByText(/Cannot delete event with existing bookings/i)).toBeInTheDocument();
    expect(overviewSpy).toHaveBeenCalledTimes(3);
  });
});
