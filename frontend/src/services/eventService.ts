import { apiClient } from './apiClient';

export interface EventSummary {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDate: string;
  ticketPrice: number;
  availableSeats: number;
}

interface EventsListResponse {
  events: EventSummary[];
}

export async function fetchUpcomingEvents(): Promise<EventSummary[]> {
  const { data } = await apiClient.get<EventsListResponse>('/events');
  return data.events;
}
