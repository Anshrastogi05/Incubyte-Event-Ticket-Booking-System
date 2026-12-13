import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as bookingService from '../services/bookingService';
import * as eventService from '../services/eventService';

function seedUser() {
  window.localStorage.setItem('auth_token', 'test-jwt');
  window.localStorage.setItem(
    'auth_user',
    JSON.stringify({ id: 'u-1', name: 'Asha Rao', email: 'asha@example.com', role: 'USER' }),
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

describe('Task 3.2 — Booking Experience & Book More Ticket Flow', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('calculates total preview, books tickets, shows Book more ticket without Already Booked, and allows booking another batch', async () => {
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
          availableSeats: 2,
        },
      ]);

    const firstBooking: bookingService.BookingWithEvent = {
      id: 'b-101',
      userId: 'u-1',
      eventId: 'e-1',
      tickets: 2,
      totalPrice: 300,
      bookingDate: '2027-01-20T12:00:00.000Z',
      status: 'CONFIRMED',
      event: {
        id: 'e-1',
        eventCode: 'CONF-201',
        name: 'Distributed Systems Forum',
        venue: 'Hall A, Bengaluru',
        category: 'Technology',
        eventDate: '2027-06-10T10:00:00.000Z',
        ticketPrice: 150,
      },
    };
    const secondBooking: bookingService.BookingWithEvent = {
      ...firstBooking,
      id: 'b-102',
      tickets: 1,
      totalPrice: 150,
    };

    vi.spyOn(bookingService, 'getMyBookings')
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([firstBooking])
      .mockResolvedValueOnce([secondBooking, firstBooking]);

    const bookSpy = vi
      .spyOn(bookingService, 'bookEventTickets')
      .mockResolvedValueOnce({
        id: 'b-101',
        userId: 'u-1',
        eventId: 'e-1',
        tickets: 2,
        totalPrice: 300,
        bookingDate: '2027-01-20T12:00:00.000Z',
        status: 'CONFIRMED',
      })
      .mockResolvedValueOnce({
        id: 'b-102',
        userId: 'u-1',
        eventId: 'e-1',
        tickets: 1,
        totalPrice: 150,
        bookingDate: '2027-01-20T12:05:00.000Z',
        status: 'CONFIRMED',
      });

    const user = userEvent.setup();
    renderEvents();

    await user.click(await screen.findByRole('button', { name: /View details/i }));

    const qtyInput = screen.getByLabelText(/Number of tickets/i);
    const totalSection = screen.getByText(/Estimated total/i).parentElement as HTMLElement;
    expect(within(totalSection).getByText(/150\.00/)).toBeInTheDocument();

    await user.clear(qtyInput);
    await user.type(qtyInput, '6');
    await user.click(screen.getByRole('button', { name: /Confirm booking/i }));
    expect(await screen.findByText(/Only 5 seats available/i)).toBeInTheDocument();
    expect(bookSpy).not.toHaveBeenCalled();

    await user.clear(qtyInput);
    await user.type(qtyInput, '2');
    expect(within(totalSection).getByText(/300\.00/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Confirm booking/i }));

    await waitFor(() => {
      expect(bookSpy).toHaveBeenCalledWith('e-1', 2);
    });

    // Never says "Already Booked" or "already confirmed"; shows "Book more ticket" action
    expect(screen.queryByText(/Already Booked/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/already confirmed/i)).not.toBeInTheDocument();
    expect(screen.getByText(/b-101/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View in My Bookings/i })).toHaveAttribute(
      'href',
      '/bookings',
    );

    const bookMoreBtn = await screen.findByRole('button', { name: /Book more ticket/i });
    expect(bookMoreBtn).toBeEnabled();
    await user.click(bookMoreBtn);

    // Booking form reopens so user can purchase another batch for the same show
    const secondQtyInput = screen.getByLabelText(/Number of tickets/i);
    await user.clear(secondQtyInput);
    await user.type(secondQtyInput, '1');
    await user.click(screen.getByRole('button', { name: /Confirm booking/i }));

    await waitFor(() => {
      expect(bookSpy).toHaveBeenCalledWith('e-1', 1);
    });
    expect(await screen.findByText(/b-102/i)).toBeInTheDocument();
    expect(upcomingSpy).toHaveBeenCalledTimes(3);
  });

  it('shows Book more ticket for previously booked events on reload and prevents duplicate in-flight submits', async () => {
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
        {
          id: 'e-2',
          eventCode: 'JAZZ-300',
          name: 'Acoustic Night',
          venue: 'Blue Note, Mumbai',
          category: 'Music',
          eventDate: '2027-07-10T18:00:00.000Z',
          ticketPrice: 100,
          availableSeats: 10,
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
          availableSeats: 4,
        },
        {
          id: 'e-2',
          eventCode: 'JAZZ-300',
          name: 'Acoustic Night',
          venue: 'Blue Note, Mumbai',
          category: 'Music',
          eventDate: '2027-07-10T18:00:00.000Z',
          ticketPrice: 100,
          availableSeats: 0,
        },
      ]);

    const existingBookingOne: bookingService.BookingWithEvent = {
      id: 'bk-existing-1',
      userId: 'u-1',
      eventId: 'e-1',
      tickets: 3,
      totalPrice: 450,
      bookingDate: '2027-01-10T09:00:00.000Z',
      status: 'CONFIRMED',
      event: {
        id: 'e-1',
        eventCode: 'CONF-201',
        name: 'Distributed Systems Forum',
        venue: 'Hall A, Bengaluru',
        category: 'Technology',
        eventDate: '2027-06-10T10:00:00.000Z',
        ticketPrice: 150,
      },
    };
    const secondBookingCreated: bookingService.BookingWithEvent = {
      id: 'b-999',
      userId: 'u-1',
      eventId: 'e-2',
      tickets: 1,
      totalPrice: 100,
      bookingDate: '2027-01-20T12:00:00.000Z',
      status: 'CONFIRMED',
      event: {
        id: 'e-2',
        eventCode: 'JAZZ-300',
        name: 'Acoustic Night',
        venue: 'Blue Note, Mumbai',
        category: 'Music',
        eventDate: '2027-07-10T18:00:00.000Z',
        ticketPrice: 100,
      },
    };

    vi.spyOn(bookingService, 'getMyBookings')
      .mockResolvedValueOnce([existingBookingOne])
      .mockResolvedValueOnce([existingBookingOne, secondBookingCreated]);

    let resolveBooking!: (value: bookingService.BookingRecord) => void;
    const pendingPromise = new Promise<bookingService.BookingRecord>((resolve) => {
      resolveBooking = resolve;
    });
    const bookSpy = vi.spyOn(bookingService, 'bookEventTickets').mockReturnValueOnce(pendingPromise);

    const user = userEvent.setup();
    renderEvents();

    // e-1 already has a CONFIRMED booking -> shows "Book more ticket" instead of blocking with "Already Booked"
    const row1 = (await screen.findByText('Distributed Systems Forum')).closest('tr')!;
    await user.click(within(row1).getByRole('button', { name: /View details/i }));
    expect(screen.queryByText(/Already Booked/i)).not.toBeInTheDocument();
    expect(screen.getByText(/bk-existing-1/i)).toBeInTheDocument();
    const bookMoreExisting = screen.getByRole('button', { name: /Book more ticket/i });
    expect(bookMoreExisting).toBeEnabled();
    await user.click(bookMoreExisting);
    expect(screen.getByRole('button', { name: /Confirm booking/i })).toBeInTheDocument();

    // Open e-2 and test duplicate click prevention during submission
    const row2 = screen.getByText('Acoustic Night').closest('tr')!;
    await user.click(within(row2).getByRole('button', { name: /View details/i }));

    const submitBtn = screen.getByRole('button', { name: /Confirm booking/i });
    await user.click(submitBtn);
    await user.click(submitBtn);
    expect(bookSpy).toHaveBeenCalledTimes(1);

    resolveBooking({
      id: 'b-999',
      userId: 'u-1',
      eventId: 'e-2',
      tickets: 1,
      totalPrice: 100,
      bookingDate: '2027-01-20T12:00:00.000Z',
      status: 'CONFIRMED',
    });
    expect(await screen.findByText(/b-999/i)).toBeInTheDocument();
  });
});
