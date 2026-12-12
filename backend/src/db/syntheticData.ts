import { createHash } from 'node:crypto';
import { type BookingStatus } from '../repositories/types';

export interface SyntheticUserSpec {
  id: string;
  name: string;
  email: string;
}

export interface SyntheticEventSpec {
  id: string;
  eventCode: string;
  name: string;
  description: string;
  venue: string;
  category: string;
  eventDate: Date;
  ticketPrice: number;
  totalSeats: number;
}

export interface SyntheticBookingSpec {
  id: string;
  userEmail: string;
  eventCode: string;
  tickets: number;
  status: BookingStatus;
  bookingDate: Date;
}

export interface SyntheticDataset {
  users: SyntheticUserSpec[];
  events: SyntheticEventSpec[];
  bookings: SyntheticBookingSpec[];
}

export interface GenerateSyntheticOptions {
  referenceDate?: Date;
  namespace?: string;
}

function deterministicUuid(namespace: string, key: string): string {
  const hex = createHash('sha256').update(`${namespace}:${key}`).digest('hex');
  const part1 = hex.slice(0, 8);
  const part2 = hex.slice(8, 12);
  const part3 = `4${hex.slice(13, 16)}`;
  const variantNibble = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  const part4 = `${variantNibble}${hex.slice(17, 20)}`;
  const part5 = hex.slice(20, 32);
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}

function addDays(base: Date, days: number, hourUtc = 14): Date {
  const d = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
}

export function generateSyntheticDataset(
  options: GenerateSyntheticOptions = {},
): SyntheticDataset {
  const referenceDate = options.referenceDate ?? new Date('2027-01-15T10:00:00.000Z');
  const ns = options.namespace?.trim() || 'syn';
  const codePrefix = ns.toUpperCase();

  const users: SyntheticUserSpec[] = [
    { name: 'Aarav Mehta', email: `aarav.mehta+${ns}@example.com` },
    { name: 'Diya Kulkarni', email: `diya.kulkarni+${ns}@example.com` },
    { name: 'Kabir Sharma', email: `kabir.sharma+${ns}@example.com` },
    { name: 'Meera Nair', email: `meera.nair+${ns}@example.com` },
    { name: 'Rohan Verma', email: `rohan.verma+${ns}@example.com` },
    { name: 'Tara Iyer', email: `tara.iyer+${ns}@example.com` },
  ].map((u, idx) => ({
    ...u,
    id: deterministicUuid(ns, `user-${idx + 1}`),
  }));

  const events: SyntheticEventSpec[] = [
    {
      eventCode: `EVT-${codePrefix}-01`,
      name: 'Distributed Systems Summit',
      description: 'Architecture talks on consensus, transactions, and fault tolerance.',
      venue: 'Bengaluru Convention Center',
      category: 'Technology',
      eventDate: addDays(referenceDate, 12, 9),
      ticketPrice: 299.0,
      totalSeats: 150,
    },
    {
      eventCode: `EVT-${codePrefix}-02`,
      name: 'Midnight Jazz Quartet',
      description: 'Acoustic quartet evening set in an intimate chamber hall.',
      venue: 'Blue Note Hall, Mumbai',
      category: 'Music',
      eventDate: addDays(referenceDate, 18, 19),
      ticketPrice: 120.0,
      totalSeats: 80,
    },
    {
      eventCode: `EVT-${codePrefix}-03`,
      name: 'TypeScript Craft Workshop',
      description: 'Hands-on TDD session covering strict domain modeling and Drizzle ORM.',
      venue: 'Incubyte Studio, Pune',
      category: 'Workshop',
      eventDate: addDays(referenceDate, 7, 10),
      ticketPrice: 75.5,
      totalSeats: 40,
    },
    {
      eventCode: `EVT-${codePrefix}-04`,
      name: 'City Championship Finals',
      description: 'Season finale match under floodlights.',
      venue: 'National Sports Arena, Delhi',
      category: 'Sports',
      eventDate: addDays(referenceDate, 25, 17),
      ticketPrice: 180.0,
      totalSeats: 500,
    },
    {
      eventCode: `EVT-${codePrefix}-05`,
      name: 'Chamber Theater: The Glass Room',
      description: 'Contemporary two-act stage play with live cello score.',
      venue: 'Prithvi Stage, Mumbai',
      category: 'Theater',
      eventDate: addDays(referenceDate, 15, 18),
      ticketPrice: 95.0,
      totalSeats: 60,
    },
    {
      eventCode: `EVT-${codePrefix}-06`,
      name: 'Open Source Community Meetup',
      description: 'Free lightning talks and maintainer networking evening.',
      venue: 'TechHub Commons, Hyderabad',
      category: 'Technology',
      eventDate: addDays(referenceDate, 5, 17),
      ticketPrice: 0.0,
      totalSeats: 120,
    },
    {
      eventCode: `EVT-${codePrefix}-07`,
      name: 'Front-Row Standup Showcase',
      description: 'Limited-capacity comedy showcase featuring four headliners.',
      venue: 'Canvas Loft, Bengaluru',
      category: 'Comedy',
      eventDate: addDays(referenceDate, 9, 20),
      ticketPrice: 60.0,
      totalSeats: 10,
    },
    {
      eventCode: `EVT-${codePrefix}-08`,
      name: 'Indie Electronic Live',
      description: 'Live modular synthesizer set with visual projections.',
      venue: 'Warehouse 9, Goa',
      category: 'Music',
      eventDate: addDays(referenceDate, 32, 21),
      ticketPrice: 210.0,
      totalSeats: 250,
    },
    {
      eventCode: `EVT-${codePrefix}-09`,
      name: 'PostgreSQL Internals Deep Dive',
      description: 'Full-day seminar on MVCC, locks, and query planning.',
      venue: 'Data Guild Hall, Chennai',
      category: 'Technology',
      eventDate: addDays(referenceDate, 21, 9),
      ticketPrice: 349.99,
      totalSeats: 70,
    },
    {
      eventCode: `EVT-${codePrefix}-10`,
      name: 'Autumn Symphony Gala',
      description: 'Classical orchestral repertoire from the previous season.',
      venue: 'Grand Opera House, Kolkata',
      category: 'Music',
      eventDate: addDays(referenceDate, -14, 18),
      ticketPrice: 160.0,
      totalSeats: 200,
    },
    {
      eventCode: `EVT-${codePrefix}-11`,
      name: 'Clean Code Bootcamp',
      description: 'Past engineering workshop on refactoring legacy modules.',
      venue: 'Incubyte Studio, Pune',
      category: 'Workshop',
      eventDate: addDays(referenceDate, -30, 10),
      ticketPrice: 85.0,
      totalSeats: 35,
    },
    {
      eventCode: `EVT-${codePrefix}-12`,
      name: 'Winter Half Marathon Expo',
      description: 'Completed runner packet pickup and keynote expo.',
      venue: 'Marina Pavilion, Chennai',
      category: 'Sports',
      eventDate: addDays(referenceDate, -7, 8),
      ticketPrice: 45.0,
      totalSeats: 300,
    },
  ].map((e, idx) => ({
    ...e,
    id: deterministicUuid(ns, `event-${idx + 1}`),
  }));

  const rawBookings: Omit<SyntheticBookingSpec, 'id'>[] = [
    {
      userEmail: users[0].email,
      eventCode: events[0].eventCode,
      tickets: 2,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -3, 11),
    },
    {
      userEmail: users[1].email,
      eventCode: events[0].eventCode,
      tickets: 4,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -2, 15),
    },
    {
      userEmail: users[2].email,
      eventCode: events[0].eventCode,
      tickets: 3,
      status: 'CANCELLED',
      bookingDate: addDays(referenceDate, -4, 9),
    },
    {
      userEmail: users[0].email,
      eventCode: events[1].eventCode,
      tickets: 2,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -1, 16),
    },
    {
      userEmail: users[3].email,
      eventCode: events[2].eventCode,
      tickets: 1,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -2, 12),
    },
    {
      userEmail: users[4].email,
      eventCode: events[2].eventCode,
      tickets: 2,
      status: 'CANCELLED',
      bookingDate: addDays(referenceDate, -5, 14),
    },
    {
      userEmail: users[1].email,
      eventCode: events[3].eventCode,
      tickets: 5,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -1, 10),
    },
    {
      userEmail: users[5].email,
      eventCode: events[5].eventCode,
      tickets: 3,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -1, 18),
    },
    // Fill EVT-*-07 (capacity 10) completely with CONFIRMED bookings (6 + 4 = 10 -> 0 availableSeats)
    {
      userEmail: users[2].email,
      eventCode: events[6].eventCode,
      tickets: 6,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -3, 13),
    },
    {
      userEmail: users[4].email,
      eventCode: events[6].eventCode,
      tickets: 4,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -2, 14),
    },
    {
      userEmail: users[3].email,
      eventCode: events[6].eventCode,
      tickets: 2,
      status: 'CANCELLED',
      bookingDate: addDays(referenceDate, -4, 14),
    },
    {
      userEmail: users[0].email,
      eventCode: events[8].eventCode,
      tickets: 1,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -1, 9),
    },
    // Past event bookings
    {
      userEmail: users[1].email,
      eventCode: events[9].eventCode,
      tickets: 2,
      status: 'CONFIRMED',
      bookingDate: addDays(referenceDate, -20, 11),
    },
    {
      userEmail: users[4].email,
      eventCode: events[10].eventCode,
      tickets: 1,
      status: 'CANCELLED',
      bookingDate: addDays(referenceDate, -35, 16),
    },
  ];

  const bookings: SyntheticBookingSpec[] = rawBookings.map((b, idx) => ({
    ...b,
    id: deterministicUuid(ns, `booking-${idx + 1}`),
  }));

  return { users, events, bookings };
}

export function validateSyntheticDataset(dataset: SyntheticDataset): void {
  const userEmails = new Set<string>();
  for (const user of dataset.users) {
    const normalized = user.email.toLowerCase();
    if (userEmails.has(normalized)) {
      throw new Error(`Duplicate synthetic user email: ${user.email}`);
    }
    userEmails.add(normalized);
  }

  const eventByCode = new Map<string, SyntheticEventSpec>();
  for (const evt of dataset.events) {
    if (eventByCode.has(evt.eventCode)) {
      throw new Error(`Duplicate synthetic eventCode: ${evt.eventCode}`);
    }
    if (evt.ticketPrice < 0 || evt.totalSeats < 0) {
      throw new Error(`Invalid price or capacity for event: ${evt.eventCode}`);
    }
    eventByCode.set(evt.eventCode, evt);
  }

  const confirmedByEvent = new Map<string, number>();
  const bookingIds = new Set<string>();

  for (const booking of dataset.bookings) {
    if (bookingIds.has(booking.id)) {
      throw new Error(`Duplicate synthetic booking ID: ${booking.id}`);
    }
    bookingIds.add(booking.id);

    if (!userEmails.has(booking.userEmail.toLowerCase())) {
      throw new Error(`Synthetic booking references unknown user: ${booking.userEmail}`);
    }
    const evt = eventByCode.get(booking.eventCode);
    if (!evt) {
      throw new Error(`Synthetic booking references unknown event: ${booking.eventCode}`);
    }
    if (!Number.isInteger(booking.tickets) || booking.tickets <= 0) {
      throw new Error(`Invalid synthetic ticket quantity: ${booking.tickets}`);
    }

    if (booking.status === 'CONFIRMED') {
      const current = confirmedByEvent.get(evt.eventCode) ?? 0;
      const next = current + booking.tickets;
      if (next > evt.totalSeats) {
        throw new Error(
          `Confirmed synthetic bookings exceed capacity for ${evt.eventCode} (${next} > ${evt.totalSeats})`,
        );
      }
      confirmedByEvent.set(evt.eventCode, next);
    }
  }
}
