import axios from 'axios';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { bookEventTickets, type BookingRecord } from '../services/bookingService';
import { type EventSummary } from '../services/eventService';

interface BookingFormProps {
  event: EventSummary;
  existingBooking?: BookingRecord | null;
  initialShowForm?: boolean;
  onBookingCreated?: (booking: BookingRecord) => void;
  onRefreshEvents: () => Promise<void>;
}

interface BookingFormValues {
  tickets: number;
}

export function BookingForm({
  event,
  existingBooking = null,
  initialShowForm = false,
  onBookingCreated,
  onRefreshEvents,
}: BookingFormProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [manualOpenForm, setManualOpenForm] = useState<boolean>(initialShowForm);

  const {
    register,
    watch,
    reset,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<BookingFormValues>({
    defaultValues: {
      tickets: 1,
    },
  });

  useEffect(() => {
    setConfirmedBooking(null);
    setServerError(null);
    setManualOpenForm(initialShowForm);
    reset({ tickets: 1 });
  }, [event.id, initialShowForm, reset]);

  const activeBooking = confirmedBooking ?? existingBooking;
  const isFormVisible = manualOpenForm || !activeBooking;

  const watchedTickets = Number(watch('tickets'));
  const previewQty =
    Number.isFinite(watchedTickets) && watchedTickets > 0 ? Math.floor(watchedTickets) : 0;
  const estimatedTotal = (event.ticketPrice * previewQty).toFixed(2);

  const onSubmit = async (values: BookingFormValues) => {
    setServerError(null);
    setConfirmedBooking(null);

    try {
      const booking = await bookEventTickets(event.id, Number(values.tickets));
      setConfirmedBooking(booking);
      setManualOpenForm(false);
      onBookingCreated?.(booking);
      await onRefreshEvents();
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setServerError(
          error.response?.data?.error?.message ?? 'Unable to complete booking right now.',
        );
        if (error.response?.status === 409) {
          await onRefreshEvents();
        }
      } else {
        setServerError('Unable to complete booking right now.');
      }
    }
  };

  return (
    <div className="border-t border-rule pt-4 space-y-4">
      <h3 className="text-base font-extrabold text-ink">Book tickets</h3>

      {serverError && (
        <p role="alert" className="border-l-4 border-error bg-paper-2 p-3 text-sm text-error">
          {serverError}
        </p>
      )}

      {activeBooking && !isFormVisible ? (
        <div role="status" className="border-l-4 border-accent bg-paper-2 p-4 space-y-3 text-sm">
          <p className="font-extrabold text-ink">
            {confirmedBooking ? 'Booking confirmed' : 'Recent booking on this event'}
          </p>
          <p className="text-ink-2">
            Booking ID: <strong className="num">{activeBooking.id}</strong>
          </p>
          <p className="text-ink-2">
            Tickets: <strong className="num">{activeBooking.tickets}</strong>, Total charged:{' '}
            <strong className="num">{activeBooking.totalPrice.toFixed(2)}</strong>
          </p>
          {activeBooking.bookingDate && (
            <p className="text-ink-2">
              Booked on: <span>{new Date(activeBooking.bookingDate).toLocaleString()}</span>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {event.availableSeats > 0 && (
              <button
                type="button"
                onClick={() => {
                  setServerError(null);
                  setManualOpenForm(true);
                  reset({ tickets: 1 });
                }}
                className="wf-btn wf-btn--primary"
              >
                Book more ticket
              </button>
            )}
            <Link to="/bookings" className="wf-btn wf-btn--secondary">
              View in My Bookings
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {activeBooking && (
            <p className="wf-well text-sm text-ink-2">
              Latest booking on this event: <strong className="num">{activeBooking.tickets}</strong>{' '}
              {activeBooking.tickets === 1 ? 'ticket' : 'tickets'} (ID:{' '}
              <span className="num">{activeBooking.id}</span>). Select additional tickets below.
            </p>
          )}

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="grid gap-4 sm:grid-cols-12 sm:items-end"
            noValidate
          >
            <div className="sm:col-span-4">
              <label htmlFor="booking-tickets" className="block text-xs font-medium text-ink">
                Number of tickets
              </label>
              <input
                id="booking-tickets"
                type="number"
                min={1}
                max={event.availableSeats}
                step={1}
                aria-required="true"
                aria-invalid={Boolean(errors.tickets)}
                aria-describedby="booking-tickets-msg"
                {...register('tickets', {
                  valueAsNumber: true,
                  required: 'Ticket quantity is required',
                  validate: {
                    positiveInt: (val) =>
                      (Number.isInteger(val) && val >= 1) || 'Enter at least 1 whole ticket',
                    withinSeats: (val) =>
                      val <= event.availableSeats || `Only ${event.availableSeats} seats available`,
                  },
                })}
                className="wf-input mt-1"
              />
              <p
                id="booking-tickets-msg"
                className={`wf-field-message ${errors.tickets ? 'wf-field-message--error' : ''}`}
              >
                {errors.tickets?.message ?? ''}
              </p>
            </div>

            <div className="sm:col-span-4 pb-5">
              <p className="text-xs font-medium text-muted">Estimated total</p>
              <p className="mt-1 text-lg font-extrabold text-ink num">{estimatedTotal}</p>
            </div>

            <div className="sm:col-span-4 pb-5">
              <button
                type="submit"
                disabled={isSubmitting}
                className="wf-btn wf-btn--primary w-full"
              >
                {isSubmitting ? 'Booking…' : 'Confirm booking'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
