import { apiClient } from './apiClient';
import { type EventSummary } from './eventService';

export interface AdminOverviewMetrics {
  totalEvents: number;
  upcomingEvents: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  totalTicketsBooked: number;
}

export type ActivityActionType =
  | 'BOOKING_CREATED'
  | 'BOOKING_CANCELLED'
  | 'EVENT_CREATED'
  | 'EVENT_UPDATED'
  | 'SEATS_ADDED';

export interface AdminActivityLog {
  id: string;
  actionType: ActivityActionType;
  actorId: string | null;
  eventId: string | null;
  bookingId: string | null;
  summary: string;
  createdAt: string;
}

export interface AdminEventOverview extends EventSummary {
  description: string | null;
  isFeatured: boolean;
  confirmedTickets: number;
  bookedSeats: number;
  totalSeats: number;
  occupancyPercentage: number;
  createdAt?: string;
}

export interface AdminOverviewResponse {
  metrics: AdminOverviewMetrics;
  events: AdminEventOverview[];
  recentActivity: AdminActivityLog[];
}

export interface CreateAdminEventPayload {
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

export interface UpdateAdminEventPayload {
  eventCode?: string;
  name?: string;
  description?: string | null;
  venue?: string;
  category?: string;
  eventDate?: string;
  ticketPrice?: number;
  availableSeats?: number;
  totalSeats?: number;
  isFeatured?: boolean;
}

interface EventMutationResponse {
  event: EventSummary;
}

export async function getAdminOverview(): Promise<AdminOverviewResponse> {
  const { data } = await apiClient.get<AdminOverviewResponse>('/admin/overview');
  return data;
}

export async function createAdminEvent(payload: CreateAdminEventPayload): Promise<EventSummary> {
  const { data } = await apiClient.post<EventMutationResponse>('/events', payload);
  return data.event;
}

export async function updateAdminEvent(
  eventId: string,
  payload: UpdateAdminEventPayload,
): Promise<EventSummary> {
  const { data } = await apiClient.put<EventMutationResponse>(`/events/${eventId}`, payload);
  return data.event;
}

export async function deleteAdminEvent(eventId: string): Promise<void> {
  await apiClient.delete(`/events/${eventId}`);
}

export async function addAdminEventSeats(
  eventId: string,
  quantity: number,
): Promise<EventSummary> {
  const { data } = await apiClient.post<EventMutationResponse>(`/events/${eventId}/add-seats`, {
    quantity,
  });
  return data.event;
}
