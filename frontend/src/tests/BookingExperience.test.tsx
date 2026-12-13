import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as bookingService from '../services/bookingService';
import * as eventService from '../services/eventService';

function seedUser() {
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

function renderEvents() {
  return render(
    <MemoryRouter initialEntries={['/events']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Task 3.2 — Event Booking Experience', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calculates total preview, validates quantity, submits booking, and refreshes availability', async () => {
    seedUser();
    const upcomingSpy = vi
      .spyOn(eventService, 'fetchUpcomingEvents')
      .mockResolvedValueOnce([
        {
          id: 'e-1',
          eventCode: 'CONF-201',
          name: 'Distributed Systems Forum',
          venue: 'Hall A, Bengaluru',
          category: 'Technology',
          eventDate: '2027-06-10T10:00:00.000Z',
          ticketPrice: 150,
          availableSeats: 5,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'e-1',
          eventCode: 'CONF-201',
          name: 'Distributed Systems Forum',
          venue: 'Hall A, Bengaluru',
          category: 'Technology',
          eventDate: '2027-06-10T10:00:00.000Z',
          ticketPrice: 150,
          availableSeats: 3,
        },
      ]);

    const bookSpy = vi.spyOn(bookingService, 'bookEventTickets').mockResolvedValue({
      id: 'b-101',
      userId: 'u-1',
      eventId: 'e-1',
      tickets: 2,
      totalPrice: 300,
      bookingDate: '2027-01-20T12:00:00.000Z',
      status: 'CONFIRMED',
    });

    const user = userEvent.setup();
    renderEvents();

    await user.click(await screen.findByRole('button', { name: /View details/i }));

    const qtyInput = screen.getByLabelText(/Number of tickets/i);
    const totalSection = screen.getByText(/Estimated total/i).parentElement as HTMLElement;
    expect(within(totalSection).getByText(/150\.00/)).toBeInTheDocument();

    // Reject exceeding available seats on client
    await user.clear(qtyInput);
    await user.type(qtyInput, '6');
    await user.click(screen.getByRole('button', { name: /Confirm booking/i }));
    expect(await screen.findByText(/Only 5 seats available/i)).toBeInTheDocument();
    expect(bookSpy).not.toHaveBeenCalled();

    // Valid quantity 2 -> preview updates to 300.00
    await user.clear(qtyInput);
    await user.type(qtyInput, '2');
    expect(within(totalSection).getByText(/300\.00/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Confirm booking/i }));

    await waitFor(() => {
      expect(bookSpy).toHaveBeenCalledWith('e-1', 2);
    });
    expect(await screen.findByText(/Booking confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/b-101/i)).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /Confirm booking/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Number of tickets/i)).not.toBeInTheDocument();
    const anotherBookingBtn = screen.getByRole('button', { name: /Book more tickets/i });
    expect(anotherBookingBtn).toBeInTheDocument();

    await waitFor(() => {
      expect(upcomingSpy).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByText(/3 seats available/i)).toBeInTheDocument();

    await user.click(anotherBookingBtn);
    expect(screen.getByLabelText(/Number of tickets/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm booking/i })).toBeInTheDocument();
  });

  it('prevents duplicate submissions while processing and handles 409 seat conflicts', async () => {
    seedUser();
    vi.spyOn(eventService, 'fetchUpcomingEvents')
      .mockResolvedValueOnce([
        {
          id: 'e-1',
          eventCode: 'CONF-201',
          name: 'Distributed Systems Forum',
          venue: 'Hall A, Bengaluru',
          category: 'Technology',
          eventDate: '2027-06-10T10:00:00.000Z',
          ticketPrice: 150,
          availableSeats: 4,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'e-1',
          eventCode: 'CONF-201',
          name: 'Distributed Systems Forum',
          venue: 'Hall A, Bengaluru',
          category: 'Technology',
          eventDate: '2027-06-10T10:00:00.000Z',
          ticketPrice: 150,
          availableSeats: 1,
        },
      ]);

    let rejectRequest!: (reason?: unknown) => void;
    const bookSpy = vi.spyOn(bookingService, 'bookEventTickets').mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectRequest = reject;
        }),
    );

    const user = userEvent.setup();
    renderEvents();

    await user.click(await screen.findByRole('button', { name: /View details/i }));

    const submitBtn = screen.getByRole('button', { name: /Confirm booking/i });
    await user.click(submitBtn);

    expect(submitBtn).toBeDisabled();
    await user.click(submitBtn);
    expect(bookSpy).toHaveBeenCalledTimes(1);

    const conflictErr = new AxiosError(
      'Conflict',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 409,
        statusText: 'Conflict',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {
          error: {
            code: 'CONFLICT',
            message: 'Not enough available seats for the requested ticket quantity',
          },
        },
      },
    );
    rejectRequest(conflictErr);

    expect(
      await screen.findByText(/Not enough available seats for the requested ticket quantity/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/1 seats available/i)).toBeInTheDocument();
  });
});
