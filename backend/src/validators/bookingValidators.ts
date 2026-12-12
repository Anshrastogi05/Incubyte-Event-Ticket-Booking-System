import { z } from 'zod';

export const bookEventSchema = z.object({
  tickets: z
    .number()
    .int('Ticket quantity must be a whole number')
    .positive('Ticket quantity must be greater than zero'),
});

export const bookingIdParamSchema = z.object({
  id: z.string().uuid('Invalid booking ID format'),
});

export type BookEventInput = z.infer<typeof bookEventSchema>;
