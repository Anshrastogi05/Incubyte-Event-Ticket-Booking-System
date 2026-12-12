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
  venue: string;
  category: string;
  eventDate: Date;
  ticketPrice: number;
  availableSeats: number;
  createdAt: Date;
}

export interface CreateEventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDate: Date;
  ticketPrice: number;
  availableSeats: number;
}

export interface UpdateEventInput {
  eventCode?: string;
  name?: string;
  venue?: string;
  category?: string;
  eventDate?: Date;
  ticketPrice?: number;
  availableSeats?: number;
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
  search(filters: EventSearchFilters): Promise<EventRecord[]>;
  update(id: string, input: UpdateEventInput): Promise<EventRecord | null>;
  hasBookings(eventId: string): Promise<boolean>;
  delete(id: string): Promise<boolean>;
  addSeats(id: string, quantity: number): Promise<EventRecord | null>;
}
