import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthPromptDialog } from '../components/AuthPromptDialog';
import { useAuth } from '../hooks/useAuth';
import { fetchUpcomingEvents, type EventSummary } from '../services/eventService';

function readStarredEventIds(storageScope: string): string[] {
  if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
    return [];
  }
  try {
    const rawList = window.localStorage.getItem(`starred_events_${storageScope}`);
    if (rawList) {
      const parsed: unknown = JSON.parse(rawList);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string');
      }
    }
    const legacySingle = window.localStorage.getItem(`starred_event_${storageScope}`);
    return legacySingle ? [legacySingle] : [];
  } catch {
    return [];
  }
}

function writeStarredEventIds(storageScope: string, eventIds: string[]): void {
  if (typeof window === 'undefined' || typeof window.localStorage?.setItem !== 'function') {
    return;
  }
  try {
    if (eventIds.length > 0) {
      window.localStorage.setItem(`starred_events_${storageScope}`, JSON.stringify(eventIds));
    } else {
      window.localStorage.removeItem(`starred_events_${storageScope}`);
    }
    window.localStorage.removeItem(`starred_event_${storageScope}`);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

function formatCountdown(targetIso: string, nowMs: number): string {
  const diffMs = new Date(targetIso).getTime() - nowMs;
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return 'Starting now';
  }
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${days}d ${hours}h ${minutes}m ${seconds}s`;
}

function getSeatState(seats: number): { label: string; className: string } {
  if (seats <= 0) {
    return { label: 'Sold out', className: 'text-error' };
  }
  if (seats <= 10) {
    return { label: 'Filling fast', className: 'text-accent' };
  }
  return { label: 'Open seating', className: 'text-ok' };
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="square"
        strokeLinejoin="miter"
        d="M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.1 6.6L12 17.7l-5.8 3.1 1.1-6.6-4.8-4.7 6.6-.9L12 2.5z"
      />
    </svg>
  );
}

export function HomePage() {
  const { user, token } = useAuth();
  const storageScope = user?.id ?? 'guest';
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [starredIds, setStarredIds] = useState<string[]>(() => readStarredEventIds(storageScope));
  const [promptAuthEvent, setPromptAuthEvent] = useState<EventSummary | null>(null);

  useEffect(() => {
    setStarredIds(readStarredEventIds(storageScope));
  }, [storageScope]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const syncSchedule = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchUpcomingEvents();
      const sorted = [...list].sort(
        (a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime(),
      );
      setEvents(sorted);
      setLastSyncedAt(new Date());
    } catch {
      setLoadError('Unable to sync upcoming schedule right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void syncSchedule();
  }, [syncSchedule]);

  const categories = useMemo(() => {
    const unique = new Set(events.map((event) => event.category));
    return ['ALL', ...Array.from(unique).sort()];
  }, [events]);

  const filteredEvents = useMemo(() => {
    if (selectedCategory === 'ALL') {
      return events;
    }
    return events.filter((event) => event.category === selectedCategory);
  }, [events, selectedCategory]);

  const starredEvents = useMemo(
    () => events.filter((event) => starredIds.includes(event.id)),
    [events, starredIds],
  );

  const spotlightEvents = useMemo(() => {
    if (starredEvents.length > 0) {
      return starredEvents;
    }
    if (events.length === 0) {
      return [];
    }
    const nextBookable = events.find((event) => event.availableSeats > 0) ?? events[0];
    return [nextBookable];
  }, [events, starredEvents]);

  const metrics = useMemo(() => {
    const openSeats = events.reduce((sum, event) => sum + event.availableSeats, 0);
    const venuesCount = new Set(events.map((event) => event.venue)).size;
    const categoryCount = new Set(events.map((event) => event.category)).size;
    return {
      upcomingCount: events.length,
      openSeats,
      venuesCount,
      categoryCount,
    };
  }, [events]);

  const handleToggleStar = (eventId: string) => {
    const exists = starredIds.includes(eventId);
    const next = exists ? starredIds.filter((id) => id !== eventId) : [...starredIds, eventId];
    setStarredIds(next);
    writeStarredEventIds(storageScope, next);
  };

  return (
    <div className="space-y-10">
      <AuthPromptDialog
        open={Boolean(promptAuthEvent)}
        eventName={promptAuthEvent?.name}
        onClose={() => setPromptAuthEvent(null)}
      />
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start border-b-2 border-ink pb-8">
        <section className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-muted">
            <span className="border border-rule bg-paper-3 px-2.5 py-1 text-ink num">
              Live clock: {new Date(nowMs).toLocaleTimeString()}
            </span>
            {lastSyncedAt && (
              <span className="num">
                Last synced: {lastSyncedAt.toLocaleTimeString()}
              </span>
            )}
          </div>

          <h1>Live events, clear seating.</h1>
          <p className="lead text-ink-2">
            Browse upcoming events, check real-time seat availability, and manage your account.
          </p>

          {user ? (
            <div className="wf-well border-l-4 border-accent space-y-3">
              <p className="text-sm text-ink">
                Signed in as <strong>{user.name}</strong> ({user.email}).
              </p>
              <div className="flex flex-wrap gap-3">
                <Link to="/events" className="wf-btn wf-btn--primary">
                  Open schedule
                </Link>
                <Link to="/bookings" className="wf-btn wf-btn--secondary">
                  Ticket history
                </Link>
                {user.role === 'ADMIN' && (
                  <Link to="/admin" className="wf-btn wf-btn--secondary">
                    Open admin workspace
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Link to="/events" className="wf-btn wf-btn--primary">
                Browse events
              </Link>
              <Link to="/login" className="wf-btn wf-btn--secondary">
                Sign in
              </Link>
              <Link to="/register" className="wf-btn wf-btn--secondary">
                Create account
              </Link>
            </div>
          )}
        </section>

        <aside className="lg:col-span-5">
          <dl className="wf-directory">
            <div className="wf-directory-row">
              <dt className="text-sm font-extrabold text-ink">Real-time upcoming schedule</dt>
              <dd className="text-sm text-ink-2">
                Concerts, conferences, and workshops ordered chronologically from live inventory.
              </dd>
            </div>
            <div className="wf-directory-row">
              <dt className="text-sm font-extrabold text-ink">Starred event spotlight</dt>
              <dd className="text-sm text-ink-2">
                Star multiple upcoming events to track their countdowns and jump straight to booking.
              </dd>
            </div>
            <div className="wf-directory-row">
              <dt className="text-sm font-extrabold text-ink">Transactional seat reservation</dt>
              <dd className="text-sm text-ink-2">
                Single-submission ticket confirmation with instant self-service cancellation before start.
              </dd>
            </div>
          </dl>
        </aside>
      </div>

      <div className="space-y-8">
          <section aria-label="Live schedule metrics" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-ink">Schedule snapshot</h2>
              <button
                type="button"
                onClick={() => void syncSchedule()}
                disabled={loading}
                className="wf-btn wf-btn--secondary"
              >
                {loading ? 'Syncing…' : 'Sync schedule'}
              </button>
            </div>

            <div className="wf-directory grid sm:grid-cols-2 lg:grid-cols-4">
              <div className="p-4 border-b lg:border-b-0 sm:border-r border-rule">
                <p className="text-xs font-medium text-muted">Upcoming events</p>
                <p className="mt-2 text-2xl font-extrabold text-ink num">{metrics.upcomingCount}</p>
              </div>
              <div className="p-4 border-b lg:border-b-0 sm:border-r border-rule">
                <p className="text-xs font-medium text-muted">Total open seats</p>
                <p className="mt-2 text-2xl font-extrabold text-ink num">{metrics.openSeats}</p>
              </div>
              <div className="p-4 border-b sm:border-b-0 sm:border-r border-rule">
                <p className="text-xs font-medium text-muted">Active venues</p>
                <p className="mt-2 text-2xl font-extrabold text-ink num">{metrics.venuesCount}</p>
              </div>
              <div className="p-4">
                <p className="text-xs font-medium text-muted">Categories</p>
                <p className="mt-2 text-2xl font-extrabold text-ink num">{metrics.categoryCount}</p>
              </div>
            </div>
          </section>

          {loadError && (
            <div role="alert" className="wf-alert wf-alert--error">
              {loadError}
            </div>
          )}

          {spotlightEvents.length > 0 && (
            <section aria-label="Star event spotlight" className="wf-panel space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-3">
                <p className="inline-flex items-center gap-1.5 text-sm font-extrabold text-accent">
                  <StarIcon filled={starredEvents.length > 0} />
                  <span>
                    {starredEvents.length > 0
                      ? `Starred events (${starredEvents.length})`
                      : 'Featured next event'}
                  </span>
                </p>
                {starredEvents.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStarredIds([]);
                      writeStarredEventIds(storageScope, []);
                    }}
                    className="wf-btn wf-btn--secondary"
                  >
                    Clear stars
                  </button>
                )}
              </div>

              <div className="divide-y divide-rule">
                {spotlightEvents.map((spotlightEvent) => {
                  const isStarred = starredIds.includes(spotlightEvent.id);
                  const seatState = getSeatState(spotlightEvent.availableSeats);
                  const soldOut = spotlightEvent.availableSeats <= 0;

                  return (
                    <div
                      key={spotlightEvent.id}
                      data-testid={`spotlight-event-${spotlightEvent.id}`}
                      className="py-5 first:pt-0 last:pb-0 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <h2 className="text-xl font-extrabold text-ink">{spotlightEvent.name}</h2>
                          <p className="text-sm text-muted">
                            {spotlightEvent.eventCode} / {spotlightEvent.category} / {spotlightEvent.venue}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            aria-pressed={isStarred}
                            onClick={() => handleToggleStar(spotlightEvent.id)}
                            className="wf-btn wf-btn--secondary inline-flex items-center gap-2"
                          >
                            <StarIcon filled={isStarred} />
                            <span>{isStarred ? 'Unstar' : 'Star event'}</span>
                          </button>

                          {soldOut ? (
                            <button type="button" disabled className="wf-btn wf-btn--secondary">
                              Sold out
                            </button>
                          ) : user && token ? (
                            <Link
                              to={`/events?eventId=${spotlightEvent.id}`}
                              className="wf-btn wf-btn--primary"
                            >
                              Reserve seats
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPromptAuthEvent(spotlightEvent)}
                              className="wf-btn wf-btn--primary"
                            >
                              Reserve seats
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                        <div className="wf-well">
                          <p className="text-xs font-medium text-muted">Countdown</p>
                          <p className="mt-1 text-base font-extrabold text-ink num">
                            {formatCountdown(spotlightEvent.eventDate, nowMs)}
                          </p>
                        </div>
                        <div className="wf-well">
                          <p className="text-xs font-medium text-muted">Event date</p>
                          <p className="mt-1 font-medium text-ink">
                            {new Date(spotlightEvent.eventDate).toLocaleString()}
                          </p>
                        </div>
                        <div className="wf-well">
                          <p className="text-xs font-medium text-muted">Ticket price</p>
                          <p className="mt-1 font-extrabold text-ink num">
                            {spotlightEvent.ticketPrice.toFixed(2)}
                          </p>
                        </div>
                        <div className="wf-well">
                          <p className="text-xs font-medium text-muted">Seat status</p>
                          <p className={`mt-1 font-extrabold num ${seatState.className}`}>
                            {seatState.label} ({spotlightEvent.availableSeats})
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section aria-label="Real-time upcoming schedule" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-base font-extrabold text-ink">Upcoming schedule board</h2>
              {categories.length > 1 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Filter schedule by category">
                  {categories.map((category) => {
                    const active = selectedCategory === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setSelectedCategory(category)}
                        className={`wf-btn ${active ? 'wf-btn--primary' : 'wf-btn--secondary'}`}
                      >
                        {category === 'ALL' ? 'All categories' : category}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {loading && events.length === 0 ? (
              <p className="text-sm text-muted">Loading upcoming events…</p>
            ) : filteredEvents.length === 0 ? (
              <div className="wf-panel">
                <p className="text-sm text-muted">No upcoming events match this category.</p>
              </div>
            ) : (
              <div className="wf-directory">
                {filteredEvents.map((event) => {
                  const isStarred = starredIds.includes(event.id);
                  const seatState = getSeatState(event.availableSeats);
                  const soldOut = event.availableSeats <= 0;
                  return (
                    <div
                      key={event.id}
                      data-testid={`schedule-row-${event.id}`}
                      className="wf-directory-row lg:grid-cols-12 lg:items-center gap-4"
                    >
                      <div className="lg:col-span-3 text-sm">
                        <p className="font-extrabold text-ink num">
                          {new Date(event.eventDate).toLocaleDateString()}
                        </p>
                        <p className="text-xs text-muted num">
                          {new Date(event.eventDate).toLocaleTimeString()}
                        </p>
                      </div>

                      <div className="lg:col-span-4">
                        <p className="font-extrabold text-ink">{event.name}</p>
                        <p className="text-xs text-muted">
                          {event.eventCode} / {event.category} / {event.venue}
                        </p>
                      </div>

                      <div className="lg:col-span-2 text-sm">
                        <p className="font-extrabold text-ink num">
                          {event.ticketPrice.toFixed(2)}
                        </p>
                        <p className={`text-xs font-medium num ${seatState.className}`}>
                          {seatState.label} ({event.availableSeats} left)
                        </p>
                      </div>

                      <div className="lg:col-span-3 flex flex-wrap lg:justify-end gap-2">
                        <button
                          type="button"
                          aria-pressed={isStarred}
                          onClick={() => handleToggleStar(event.id)}
                          className={`wf-btn inline-flex items-center gap-1.5 ${
                            isStarred ? 'wf-btn--primary' : 'wf-btn--secondary'
                          }`}
                        >
                          <StarIcon filled={isStarred} />
                          <span>{isStarred ? 'Starred' : 'Star event'}</span>
                        </button>
                        {!soldOut &&
                          (user && token ? (
                            <Link
                              to={`/events?eventId=${event.id}`}
                              className="wf-btn wf-btn--secondary"
                            >
                              Reserve seats
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPromptAuthEvent(event)}
                              className="wf-btn wf-btn--secondary"
                            >
                              Reserve seats
                            </button>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
    </div>
  );
}
