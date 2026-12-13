export type UserRole = 'USER' | 'ADMIN';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
}

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  role?: UserRole;
}

export interface IUserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(input: CreateUserInput): Promise<UserRecord>;
  updatePassword(id: string, passwordHash: string): Promise<boolean>;
}

export interface EventRecord {
  id: string;
  eventCode: string;
  name: string;
  description: string | null;
  venue: string;
  category: string;
  eventDate: Date;
  ticketPrice: number;
  availableSeats: number;
  isFeatured: boolean;
  createdAt: Date;
}

export interface CreateEventInput {
  eventCode: string;
  name: string;
  description?: string | null;
  venue: string;
  category: string;
  eventDate: Date;
  ticketPrice: number;
  availableSeats: number;
  isFeatured?: boolean;
}

export interface UpdateEventInput {
  eventCode?: string;
  name?: string;
  description?: string | null;
  venue?: string;
  category?: string;
  eventDate?: Date;
  ticketPrice?: number;
  availableSeats?: number;
  totalSeats?: number;
  isFeatured?: boolean;
}

export interface EventSearchFilters {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: Date;
  endDate?: Date;
  minPrice?: number;
  maxPrice?: number;
}

export interface IEventRepository {
  create(input: CreateEventInput): Promise<EventRecord>;
  findById(id: string): Promise<EventRecord | null>;
  findByEventCode(eventCode: string): Promise<EventRecord | null>;
  findUpcoming(referenceDate?: Date): Promise<EventRecord[]>;
  findAll(): Promise<EventRecord[]>;
  search(filters: EventSearchFilters): Promise<EventRecord[]>;
  update(id: string, input: UpdateEventInput): Promise<EventRecord | null>;
  hasBookings(eventId: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  addSeats(id: string, quantity: number): Promise<EventRecord | null>;
}

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface BookingRecord {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  bookingDate: Date;
  status: BookingStatus;
}

export interface BookingWithEventRecord {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  bookingDate: Date;
  status: BookingStatus;
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: string;
    eventDate: Date;
    ticketPrice: number;
  };
}

export interface CreateBookingTransactionalInput {
  userId: string;
  eventId: string;
  tickets: number;
  now?: Date;
}

export interface CancelBookingTransactionalInput {
  bookingId: string;
  userId: string;
  now?: Date;
}

export interface BookingSystemSummary {
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  totalTicketsBooked: number;
  confirmedTicketsByEvent: Record<string, number>;
}

export interface IBookingRepository {
  createBookingTransactional(input: CreateBookingTransactionalInput): Promise<BookingRecord>;
  cancelBookingTransactional(input: CancelBookingTransactionalInput): Promise<BookingRecord>;
  findById(id: string): Promise<BookingRecord | null>;
  findByUserId(userId: string): Promise<BookingWithEventRecord[]>;
  getConfirmedTicketsCount(eventId: string): Promise<number>;
  getSystemSummary(): Promise<BookingSystemSummary>;
}

export type ActivityActionType =
  | 'BOOKING_CREATED'
  | 'BOOKING_CANCELLED'
  | 'EVENT_CREATED'
  | 'EVENT_UPDATED'
  | 'SEATS_ADDED';

export interface ActivityLogRecord {
  id: string;
  actionType: ActivityActionType;
  actorId: string | null;
  eventId: string | null;
  bookingId: string | null;
  summary: string;
  createdAt: Date;
}

export interface CreateActivityLogInput {
  actionType: ActivityActionType;
  actorId?: string | null;
  eventId?: string | null;
  bookingId?: string | null;
  summary: string;
}

export interface IActivityLogRepository {
  record(input: CreateActivityLogInput): Promise<ActivityLogRecord>;
  findRecent(limit?: number): Promise<ActivityLogRecord[]>;
}
