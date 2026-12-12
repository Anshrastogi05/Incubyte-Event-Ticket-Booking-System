import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { fetchUpcomingEvents, type EventSummary } from '../services/eventService';

export function EventsShellPage() {
  const { user, token } = useAuth();
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchUpcomingEvents();
      setEvents(list);
    } catch {
      setError('Unable to load upcoming events right now.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      void loadEvents();
    }
  }, [token, loadEvents]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <h1>Events schedule</h1>
          <p className="mt-2 text-sm text-muted">
            Upcoming events and live seat availability.
          </p>
        </div>
        {token && (
          <button
            type="button"
            onClick={() => void loadEvents()}
            disabled={loading}
            className="wf-btn wf-btn--secondary"
          >
            Refresh schedule
          </button>
        )}
      </div>

      {!user || !token ? (
        <div className="wf-panel space-y-4">
          <h2 className="text-lg">Authentication required</h2>
          <p className="text-sm text-ink-2">
            Sign in to view upcoming events and available seats.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/login" className="wf-btn wf-btn--primary">
              Sign in
            </Link>
            <Link to="/register" className="wf-btn wf-btn--secondary">
              Create account
            </Link>
          </div>
        </div>
      ) : loading ? (
        <div className="wf-well space-y-3" aria-busy="true" aria-label="Loading events schedule">
          <div className="h-6 w-2/3 bg-rule/60" />
          <div className="h-10 w-full bg-rule/50" />
          <div className="h-10 w-full bg-rule/40" />
        </div>
      ) : error ? (
        <div role="alert" className="wf-panel space-y-3 border-error">
          <p className="text-sm font-medium text-error">{error}</p>
          <button
            type="button"
            onClick={() => void loadEvents()}
            className="wf-btn wf-btn--secondary"
          >
            Retry request
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className="wf-well space-y-2">
          <h2 className="text-lg">No upcoming events scheduled</h2>
          <p className="text-sm text-ink-2">
            No upcoming events are listed right now. Please check back later.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="wf-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Event</th>
                <th>Venue</th>
                <th>Category</th>
                <th>Date</th>
                <th>Price</th>
                <th>Available seats</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td className="font-medium text-ink">{event.eventCode}</td>
                  <td className="font-extrabold text-ink">{event.name}</td>
                  <td>{event.venue}</td>
                  <td>{event.category}</td>
                  <td>{new Date(event.eventDate).toLocaleDateString()}</td>
                  <td>{event.ticketPrice.toFixed(2)}</td>
                  <td className="font-extrabold text-accent">{event.availableSeats}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
