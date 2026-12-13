import { type ReactNode } from 'react';
import { isEventPast, type EventSummary } from '../services/eventService';

interface EventDetailsPanelProps {
  event: EventSummary;
  onClose: () => void;
  bookingSlot?: ReactNode;
  detailsSlot?: ReactNode;
  hasActiveBooking?: boolean;
}

export function EventDetailsPanel({
  event,
  onClose,
  bookingSlot,
  detailsSlot,
  hasActiveBooking = false,
}: EventDetailsPanelProps) {
  const past = isEventPast(event.eventDate);
  const soldOut = event.availableSeats <= 0;
  const statusLabel = past ? 'Past event' : soldOut ? 'Sold out' : `${event.availableSeats} seats available`;

  return (
    <section
      aria-label="Event details"
      className="wf-panel space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule pb-4">
        <div>
          <p className="text-xs font-medium text-muted">
            {event.eventCode}, {event.category}
            {event.isFeatured ? ' / Featured' : ''}
          </p>
          <h2 className="mt-1 text-xl font-extrabold text-ink">{event.name}</h2>
          {event.description && (
            <p className="mt-2 text-sm text-ink-2">{event.description}</p>
          )}
        </div>
        <button type="button" onClick={onClose} className="wf-btn wf-btn--secondary">
          Close details
        </button>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
        <div>
          <dt className="text-xs font-medium text-muted">Venue</dt>
          <dd className="mt-1 font-medium text-ink">{event.venue}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted">Date &amp; time</dt>
          <dd className="mt-1 font-medium text-ink">
            {new Date(event.eventDate).toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted">Ticket price</dt>
          <dd className="mt-1 font-extrabold text-ink num">{event.ticketPrice.toFixed(2)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted">Availability</dt>
          <dd
            className={`mt-1 font-extrabold num ${
              past || soldOut ? 'text-error' : 'text-accent'
            }`}
          >
            {statusLabel}
          </dd>
        </div>
      </dl>

      {detailsSlot ?? null}

      {hasActiveBooking ? (
        bookingSlot ?? null
      ) : past ? (
        <p className="wf-well text-sm text-ink-2">
          This event has already started or ended. Ticket booking is closed.
        </p>
      ) : soldOut ? (
        <p className="wf-well text-sm text-ink-2">
          All seats for this event are currently booked.
        </p>
      ) : (
        bookingSlot ?? null
      )}
    </section>
  );
}
