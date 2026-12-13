import {
  type EventRecord,
  type IBookingRepository,
  type IEventRepository,
} from '../repositories/types';

export interface AdminOverviewMetrics {
  totalEvents: number;
  upcomingEvents: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  totalTicketsBooked: number;
}

export interface AdminEventOverview extends EventRecord {
  confirmedTickets: number;
  totalSeats: number;
}

export interface AdminOverviewData {
  metrics: AdminOverviewMetrics;
  events: AdminEventOverview[];
}

export class AdminService {
  constructor(
    private readonly eventRepository: IEventRepository,
    private readonly bookingRepository: IBookingRepository,
  ) {}

  async getOverview(referenceDate: Date = new Date()): Promise<AdminOverviewData> {
    const [allEvents, summary] = await Promise.all([
      this.eventRepository.findAll(),
      this.bookingRepository.getSystemSummary(),
    ]);

    const refTime = referenceDate.getTime();
    let upcomingEvents = 0;

    const eventsWithTotals: AdminEventOverview[] = allEvents.map((event) => {
      if (event.eventDate.getTime() > refTime) {
        upcomingEvents += 1;
      }
      const confirmedTickets = summary.confirmedTicketsByEvent[event.id] ?? 0;
      return {
        ...event,
        confirmedTickets,
        totalSeats: event.availableSeats + confirmedTickets,
      };
    });

    return {
      metrics: {
        totalEvents: allEvents.length,
        upcomingEvents,
        totalBookings: summary.totalBookings,
        confirmedBookings: summary.confirmedBookings,
        cancelledBookings: summary.cancelledBookings,
        totalTicketsBooked: summary.totalTicketsBooked,
      },
      events: eventsWithTotals,
    };
  }
}

