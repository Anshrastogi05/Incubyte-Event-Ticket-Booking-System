import axios from 'axios';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import {
  cancelBooking,
  getMyBookings,
  type BookingWithEvent,
} from '../services/bookingService';
import { isEventPast } from '../services/eventService';

function getErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return error.response?.data?.error?.message ?? fallback;
  }
  return fallback;
}

export function MyBookingsPage() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState<BookingWithEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!user) {
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const list = await getMyBookings();
      setBookings(list);
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Could not load your bookings. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleConfirmCancel = async (bookingId: string) => {
    if (cancellingId) {
      return;
    }
    setCancellingId(bookingId);
    setActionError(null);
    setActionSuccess(null);

    try {
      await cancelBooking(bookingId);
      setPendingCancelId(null);
      setActionSuccess(
        `Booking ${bookingId} cancelled. Reserved seats have been restored by the server.`,
      );
      await loadBookings();
    } catch (error) {
      setActionError(getErrorMessage(error, 'Could not cancel booking. Please try again.'));
    } finally {
      setCancellingId(null);
    }
  };

  if (!user) {
    return (
      <section className="wf-panel max-w-xl">
        <h1>Sign in required to view your bookings</h1>
        <p className="mt-3 text-sm text-muted">
          Access your confirmed and cancelled ticket bookings after signing in.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/login" className="wf-btn wf-btn--primary">
            Sign in
          </Link>
          <Link to="/register" className="wf-btn wf-btn--secondary">
            Create account
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <h1>My bookings</h1>
          <p className="mt-2 text-sm text-muted">
            Confirmed and cancelled ticket records for {user.name}, ordered newest first.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void loadBookings()}
            disabled={loading}
            className="wf-btn wf-btn--secondary"
          >
            {loading ? 'Refreshing...' : 'Refresh bookings'}
          </button>
          <Link to="/events" className="wf-btn wf-btn--primary">
            Browse events
          </Link>
        </div>
      </div>

      {actionSuccess && (
        <div role="status" className="wf-alert wf-alert--success">
          {actionSuccess}
        </div>
      )}

      {actionError && (
        <div role="alert" className="wf-alert wf-alert--error">
          {actionError}
        </div>
      )}

      {loadError && (
        <div role="alert" className="wf-alert wf-alert--error flex flex-wrap items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadBookings()}
            className="wf-btn wf-btn--secondary"
          >
            Retry
          </button>
        </div>
      )}

      {loading && bookings.length === 0 ? (
        <p className="text-sm text-muted">Loading your bookings…</p>
      ) : !loading && !loadError && bookings.length === 0 ? (
        <div className="wf-panel space-y-4">
          <h2>No bookings yet</h2>
          <p className="text-sm text-muted">
            You have not booked any event tickets yet. Explore upcoming events to reserve seats.
          </p>
          <div>
            <Link to="/events" className="wf-btn wf-btn--primary">
              Browse events
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => {
            const eventStarted = isEventPast(booking.event.eventDate);
            const alreadyCancelled = booking.status === 'CANCELLED';
            const canCancel = !alreadyCancelled && !eventStarted;
            const isConfirming = pendingCancelId === booking.id;
            const isBusy = cancellingId === booking.id;

            let actionLabel = 'Cancel booking';
            if (alreadyCancelled) {
              actionLabel = 'Already cancelled';
            } else if (eventStarted) {
              actionLabel = 'Event started';
            }

            return (
              <article
                key={booking.id}
                data-testid={`booking-card-${booking.id}`}
                className="wf-panel space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted">
                      {booking.event.eventCode} / {booking.event.category}
                    </p>
                    <h2 className="text-lg font-extrabold text-ink">{booking.event.name}</h2>
                    <p className="text-sm text-muted">{booking.event.venue}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 border ${
                        alreadyCancelled
                          ? 'border-line text-muted bg-paper-2'
                          : 'border-ok text-ok bg-paper-2'
                      }`}
                    >
                      {booking.status}
                    </span>

                    {!eventStarted && (
                      <Link
                        to={`/events?eventId=${booking.event.id}&bookMore=1`}
                        className="wf-btn wf-btn--primary"
                      >
                        Book more ticket
                      </Link>
                    )}

                    <button
                      type="button"
                      disabled={!canCancel || isBusy}
                      onClick={() => {
                        setActionError(null);
                        setActionSuccess(null);
                        setPendingCancelId(booking.id);
                      }}
                      className="wf-btn wf-btn--secondary"
                    >
                      {actionLabel}
                    </button>
                  </div>
                </div>

                <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <dt className="text-xs font-medium text-muted">Booking ID</dt>
                    <dd className="mt-1 font-medium text-ink break-all num">{booking.id}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted">Event date</dt>
                    <dd className="mt-1 font-medium text-ink">
                      {new Date(booking.event.eventDate).toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted">Tickets</dt>
                    <dd className="mt-1 font-medium text-ink num">{booking.tickets}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted">Total price</dt>
                    <dd className="mt-1 font-extrabold text-ink num">
                      {booking.totalPrice.toFixed(2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted">Booked on</dt>
                    <dd className="mt-1 font-medium text-ink">
                      {new Date(booking.bookingDate).toLocaleString()}
                    </dd>
                  </div>
                </dl>

                {isConfirming && canCancel && (
                  <div className="wf-well flex flex-wrap items-center justify-between gap-4">
                    <p className="text-sm text-ink">
                      Cancel this booking and restore {booking.tickets}{' '}
                      {booking.tickets === 1 ? 'ticket' : 'tickets'} back to event capacity?
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setPendingCancelId(null)}
                        className="wf-btn wf-btn--secondary"
                      >
                        Keep booking
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleConfirmCancel(booking.id)}
                        className="wf-btn wf-btn--primary"
                      >
                        {isBusy ? 'Cancelling...' : 'Confirm cancellation'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
