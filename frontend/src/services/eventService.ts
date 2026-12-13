import { apiClient } from './apiClient';

export interface EventSummary {
  id: string;
  eventCode: string;
  name: string;
  description?: string | null;
  venue: string;
  category: string;
  eventDate: string;
  ticketPrice: number;
  availableSeats: number;
  isFeatured?: boolean;
}

export interface EventSearchParams {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: number;
  maxPrice?: number;
}

interface EventsListResponse {
  events: EventSummary[];
}

export function isEventPast(eventDate: string, referenceTime = Date.now()): boolean {
  return new Date(eventDate).getTime() <= referenceTime;
}

export function isEventBookable(event: EventSummary, referenceTime = Date.now()): boolean {
  return !isEventPast(event.eventDate, referenceTime) && event.availableSeats > 0;
}

export async function fetchUpcomingEvents(): Promise<EventSummary[]> {
  const { data } = await apiClient.get<EventsListResponse>('/events');
  return data.events;
}

export async function searchEvents(params: EventSearchParams): Promise<EventSummary[]> {
  const query: Record<string, string | number> = {};
  if (params.name?.trim()) query.name = params.name.trim();
  if (params.venue?.trim()) query.venue = params.venue.trim();
  if (params.category?.trim()) query.category = params.category.trim();
  if (params.startDate?.trim()) query.startDate = params.startDate.trim();
  if (params.endDate?.trim()) query.endDate = params.endDate.trim();
  if (params.minPrice !== undefined && !Number.isNaN(params.minPrice)) {
    query.minPrice = params.minPrice;
  }
  if (params.maxPrice !== undefined && !Number.isNaN(params.maxPrice)) {
    query.maxPrice = params.maxPrice;
  }

  const { data } = await apiClient.get<EventsListResponse>('/events/search', {
    params: query,
  });
  return data.events;
}
