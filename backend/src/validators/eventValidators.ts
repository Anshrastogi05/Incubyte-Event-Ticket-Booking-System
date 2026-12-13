import { z } from 'zod';

const futureDateSchema = z.coerce
  .date()
  .refine((date) => !Number.isNaN(date.getTime()), {
    message: 'Invalid event date',
  })
  .refine((date) => date.getTime() > Date.now(), {
    message: 'Event date must be in the future',
  });

export const eventIdParamSchema = z.object({
  id: z.string().uuid('Invalid event ID format'),
});

export const createEventSchema = z.object({
  eventCode: z.string().trim().min(1, 'Event code is required').max(64),
  name: z.string().trim().min(1, 'Event name is required').max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  venue: z.string().trim().min(1, 'Venue is required').max(200),
  category: z.string().trim().min(1, 'Category is required').max(100),
  eventDate: futureDateSchema,
  ticketPrice: z.number().finite().min(0, 'Ticket price cannot be negative'),
  availableSeats: z.number().int().min(0, 'Available seats cannot be negative'),
  isFeatured: z.boolean().optional(),
});

export const updateEventSchema = z
  .object({
    eventCode: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    venue: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().min(1).max(100).optional(),
    eventDate: futureDateSchema.optional(),
    ticketPrice: z.number().finite().min(0, 'Ticket price cannot be negative').optional(),
    availableSeats: z.number().int().min(0, 'Available seats cannot be negative').optional(),
    totalSeats: z.number().int().min(0, 'Total seats cannot be negative').optional(),
    isFeatured: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const optionalDateQuery = z
  .string()
  .optional()
  .transform((val) => (val === undefined || val === '' ? undefined : new Date(val)))
  .refine((val) => val === undefined || !Number.isNaN(val.getTime()), {
    message: 'Invalid date filter',
  });

const optionalPriceQuery = z
  .string()
  .optional()
  .transform((val) => (val === undefined || val === '' ? undefined : Number(val)))
  .refine((val) => val === undefined || (Number.isFinite(val) && val >= 0), {
    message: 'Price filter must be a non-negative number',
  });

export const searchEventsSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    venue: z.string().trim().min(1).optional(),
    category: z.string().trim().min(1).optional(),
    startDate: optionalDateQuery,
    endDate: optionalDateQuery,
    minPrice: optionalPriceQuery,
    maxPrice: optionalPriceQuery,
  })
  .refine(
    (data) =>
      data.startDate === undefined ||
      data.endDate === undefined ||
      data.startDate.getTime() <= data.endDate.getTime(),
    { message: 'startDate must be earlier than or equal to endDate' },
  )
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    { message: 'minPrice cannot be greater than maxPrice' },
  );

export const addSeatsSchema = z.object({
  quantity: z.number().int().positive('Seat quantity must be greater than zero'),
});
