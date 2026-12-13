import { apiClient } from './apiClient';

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface BookingRecord {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  bookingDate: string;
  status: BookingStatus;
}

export interface BookingWithEvent extends BookingRecord {
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: string;
    eventDate: string;
    ticketPrice: number;
  };
}

interface BookResponse {
  booking: BookingRecord;
}

interface MyBookingsResponse {
  bookings: BookingWithEvent[];
}

export async function bookEventTickets(eventId: string, tickets: number): Promise<BookingRecord> {
  const { data } = await apiClient.post<BookResponse>(`/events/${eventId}/book`, { tickets });
  return data.booking;
}

export async function getMyBookings(): Promise<BookingWithEvent[]> {
  const { data } = await apiClient.get<MyBookingsResponse>('/bookings/me');
  return data.bookings;
}

export async function cancelBooking(bookingId: string): Promise<BookingRecord> {
  const { data } = await apiClient.post<BookResponse>(`/bookings/${bookingId}/cancel`);
  return data.booking;
}
