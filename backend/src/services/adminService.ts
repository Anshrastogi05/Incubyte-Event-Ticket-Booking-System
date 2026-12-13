import {
  type ActivityLogRecord,
  type EventRecord,
  type IActivityLogRepository,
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
  bookedSeats: number;
  totalSeats: number;
  occupancyPercentage: number;
}

export interface AdminOverviewData {
  metrics: AdminOverviewMetrics;
  events: AdminEventOverview[];
  recentActivity: ActivityLogRecord[];
}

export class AdminService {
  constructor(
    private readonly eventRepository: IEventRepository,
    private readonly bookingRepository: IBookingRepository,
    private readonly activityLogRepository?: IActivityLogRepository,
  ) {}

  async getOverview(referenceDate: Date = new Date()): Promise<AdminOverviewData> {
    const [allEvents, summary, recentActivity] = await Promise.all([
      this.eventRepository.findAll(),
      this.bookingRepository.getSystemSummary(),
      this.activityLogRepository ? this.activityLogRepository.findRecent(25) : Promise.resolve([]),
    ]);

    const refTime = referenceDate.getTime();
    let upcomingEvents = 0;

    const eventsWithTotals: AdminEventOverview[] = allEvents.map((event) => {
      if (event.eventDate.getTime() > refTime) {
        upcomingEvents += 1;
      }
      const confirmedTickets = summary.confirmedTicketsByEvent[event.id] ?? 0;
      const totalSeats = event.availableSeats + confirmedTickets;
      const occupancyPercentage =
        totalSeats > 0 ? Math.round((confirmedTickets / totalSeats) * 100) : 0;

      return {
        ...event,
        confirmedTickets,
        bookedSeats: confirmedTickets,
        totalSeats,
        occupancyPercentage,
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
      recentActivity,
    };
  }
}
