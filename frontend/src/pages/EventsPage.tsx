import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AuthPromptDialog } from '../components/AuthPromptDialog';
import { BookingForm } from '../components/BookingForm';
import { EventDetailsPanel } from '../components/EventDetailsPanel';
import { useAuth } from '../hooks/useAuth';
import { getMyBookings, type BookingWithEvent } from '../services/bookingService';
import {
  fetchUpcomingEvents,
  isEventPast,
  searchEvents,
  type EventSearchParams,
  type EventSummary,
} from '../services/eventService';

type SortOption = 'date-asc' | 'date-desc' | 'price-asc' | 'price-desc' | 'seats-desc';

interface FilterFormState {
  name: string;
  venue: string;
  category: string;
  minPrice: string;
  maxPrice: string;
  startDate: string;
  endDate: string;
}

const EMPTY_FILTERS: FilterFormState = {
  name: '',
  venue: '',
  category: '',
  minPrice: '',
  maxPrice: '',
  startDate: '',
  endDate: '',
};

export function EventsPage() {
  const { user, token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlEventId = searchParams.get('eventId');
  const urlBookMore = searchParams.get('bookMore') === '1';

  const [events, setEvents] = useState<EventSummary[]>([]);
  const [myBookings, setMyBookings] = useState<BookingWithEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterFormState>(EMPTY_FILTERS);
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('date-asc');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(urlEventId);
  const [promptAuthEvent, setPromptAuthEvent] = useState<EventSummary | null>(null);

  useEffect(() => {
    if (urlEventId) {
      setSelectedEventId(urlEventId);
    }
  }, [urlEventId]);

  const handleSelectEvent = useCallback(
    (eventId: string | null) => {
      setSelectedEventId(eventId);
      if (eventId) {
        setSearchParams({ eventId }, { replace: true });
      } else if (searchParams.has('eventId') || searchParams.has('bookMore')) {
        const next = new URLSearchParams(searchParams);
        next.delete('eventId');
        next.delete('bookMore');
        setSearchParams(next, { replace: true });
      }
    },
    [searchParams, setSearchParams],
  );

  const loadMyBookingsSafe = useCallback(async () => {
    if (!user || !token) {
      setMyBookings([]);
      return;
    }
    try {
      const bookings = await getMyBookings();
      setMyBookings(bookings);
    } catch {
      // Keep non-blocking if bookings endpoint is unavailable during read-only view
    }
  }, [user, token]);

  const loadUpcoming = useCallback(async () => {
    setLoading(true);
    setError(null);
    setIsSearchActive(false);
    try {
      const [list] = await Promise.all([fetchUpcomingEvents(), loadMyBookingsSafe()]);
      setEvents(list);
    } catch {
      setError('Unable to load upcoming events right now.');
    } finally {
      setLoading(false);
    }
  }, [loadMyBookingsSafe]);

  useEffect(() => {
    void loadUpcoming();
  }, [loadUpcoming]);

  const sortedEvents = useMemo(() => {
    const copy = [...events];
    copy.sort((a, b) => {
      switch (sortBy) {
        case 'date-desc':
          return new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime();
        case 'price-asc':
          return a.ticketPrice - b.ticketPrice;
        case 'price-desc':
          return b.ticketPrice - a.ticketPrice;
        case 'seats-desc':
          return b.availableSeats - a.availableSeats;
        case 'date-asc':
        default:
          return new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime();
      }
    });
    return copy;
  }, [events, sortBy]);

  const selectedEvent = useMemo(
    () => events.find((item) => item.id === selectedEventId) ?? null,
    [events, selectedEventId],
  );

  const activeBookingByEventId = useMemo(() => {
    const map = new Map<string, BookingWithEvent>();
    for (const booking of myBookings) {
      if (booking.status === 'CONFIRMED') {
        map.set(booking.eventId, booking);
      }
    }
    return map;
  }, [myBookings]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    setFilterError(null);

    const parsedMin = filters.minPrice !== '' ? Number(filters.minPrice) : undefined;
    const parsedMax = filters.maxPrice !== '' ? Number(filters.maxPrice) : undefined;

    if (parsedMin !== undefined && parsedMax !== undefined && parsedMin > parsedMax) {
      setFilterError('Minimum price cannot exceed maximum price.');
      return;
    }
    if (
      filters.startDate &&
      filters.endDate &&
      new Date(filters.startDate).getTime() > new Date(filters.endDate).getTime()
    ) {
      setFilterError('Start date cannot be after end date.');
      return;
    }

    const params: EventSearchParams = {};
    if (filters.name.trim()) params.name = filters.name.trim();
    if (filters.venue.trim()) params.venue = filters.venue.trim();
    if (filters.category.trim()) params.category = filters.category.trim();
    if (filters.startDate) params.startDate = new Date(filters.startDate).toISOString();
    if (filters.endDate) params.endDate = new Date(`${filters.endDate}T23:59:59.999Z`).toISOString();
    if (parsedMin !== undefined) params.minPrice = parsedMin;
    if (parsedMax !== undefined) params.maxPrice = parsedMax;

    if (Object.keys(params).length === 0) {
      await loadUpcoming();
      return;
    }

    setLoading(true);
    setError(null);
    setIsSearchActive(true);
    try {
      const results = await searchEvents(params);
      setEvents(results);
    } catch {
      setError('Unable to search events right now.');
    } finally {
      setLoading(false);
    }
  };

  const refreshActiveView = useCallback(async () => {
    if (isSearchActive) {
      const params: EventSearchParams = {};
      if (filters.name.trim()) params.name = filters.name.trim();
      if (filters.venue.trim()) params.venue = filters.venue.trim();
      if (filters.category.trim()) params.category = filters.category.trim();
      if (filters.startDate) params.startDate = new Date(filters.startDate).toISOString();
      if (filters.endDate) params.endDate = new Date(`${filters.endDate}T23:59:59.999Z`).toISOString();
      if (filters.minPrice !== '') params.minPrice = Number(filters.minPrice);
      if (filters.maxPrice !== '') params.maxPrice = Number(filters.maxPrice);
      const [results] = await Promise.all([searchEvents(params), loadMyBookingsSafe()]);
      setEvents(results);
      return;
    }
    const [list] = await Promise.all([fetchUpcomingEvents(), loadMyBookingsSafe()]);
    setEvents(list);
  }, [isSearchActive, filters, loadMyBookingsSafe]);

  const handleClearFilters = async () => {
    setFilters(EMPTY_FILTERS);
    setFilterError(null);
    await loadUpcoming();
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <h1>Events schedule</h1>
          <p className="mt-2 text-sm text-muted">
            Upcoming events, search filters, and live seat availability.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadUpcoming()}
          disabled={loading}
          className="wf-btn wf-btn--secondary"
        >
          Refresh schedule
        </button>
      </div>

      <AuthPromptDialog
        open={Boolean(promptAuthEvent)}
        eventName={promptAuthEvent?.name}
        onClose={() => setPromptAuthEvent(null)}
      />

      <form onSubmit={handleSearch} className="wf-panel space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="filter-name" className="block text-xs font-medium text-ink">
                  Search title
                </label>
                <input
                  id="filter-name"
                  type="text"
                  placeholder="Summit, Jazz..."
                  value={filters.name}
                  onChange={(e) => setFilters((f) => ({ ...f, name: e.target.value }))}
                  className="wf-input mt-1"
                />
              </div>
              <div>
                <label htmlFor="filter-venue" className="block text-xs font-medium text-ink">
                  Venue
                </label>
                <input
                  id="filter-venue"
                  type="text"
                  placeholder="Bengaluru, Mumbai..."
                  value={filters.venue}
                  onChange={(e) => setFilters((f) => ({ ...f, venue: e.target.value }))}
                  className="wf-input mt-1"
                />
              </div>
              <div>
                <label htmlFor="filter-category" className="block text-xs font-medium text-ink">
                  Category
                </label>
                <input
                  id="filter-category"
                  type="text"
                  placeholder="Technology, Music..."
                  value={filters.category}
                  onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
                  className="wf-input mt-1"
                />
              </div>
              <div>
                <label htmlFor="sort-events" className="block text-xs font-medium text-ink">
                  Sort by
                </label>
                <select
                  id="sort-events"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="wf-input mt-1"
                >
                  <option value="date-asc">Date (soonest)</option>
                  <option value="date-desc">Date (latest)</option>
                  <option value="price-asc">Price (low to high)</option>
                  <option value="price-desc">Price (high to low)</option>
                  <option value="seats-desc">Seats (most available)</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="filter-min-price" className="block text-xs font-medium text-ink">
                  Min price
                </label>
                <input
                  id="filter-min-price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={filters.minPrice}
                  onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value }))}
                  className="wf-input mt-1"
                />
              </div>
              <div>
                <label htmlFor="filter-max-price" className="block text-xs font-medium text-ink">
                  Max price
                </label>
                <input
                  id="filter-max-price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={filters.maxPrice}
                  onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value }))}
                  className="wf-input mt-1"
                />
              </div>
              <div>
                <label htmlFor="filter-start-date" className="block text-xs font-medium text-ink">
                  From date
                </label>
                <input
                  id="filter-start-date"
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
                  className="wf-input mt-1"
                />
              </div>
              <div>
                <label htmlFor="filter-end-date" className="block text-xs font-medium text-ink">
                  To date
                </label>
                <input
                  id="filter-end-date"
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
                  className="wf-input mt-1"
                />
              </div>
            </div>

            {filterError && (
              <p role="alert" className="text-xs font-medium text-error">
                {filterError}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={loading} className="wf-btn wf-btn--primary">
                Search events
              </button>
              <button
                type="button"
                onClick={() => void handleClearFilters()}
                disabled={loading}
                className="wf-btn wf-btn--secondary"
              >
                Clear filters
              </button>
            </div>
          </form>

          {selectedEvent && (
            <EventDetailsPanel
              event={selectedEvent}
              hasActiveBooking={activeBookingByEventId.has(selectedEvent.id)}
              onClose={() => handleSelectEvent(null)}
              bookingSlot={
                user && token ? (
                  <BookingForm
                    key={selectedEvent.id}
                    event={selectedEvent}
                    existingBooking={activeBookingByEventId.get(selectedEvent.id) ?? null}
                    initialShowForm={urlBookMore}
                    onBookingCreated={(booking) => {
                      setMyBookings((prev) => [
                        {
                          ...booking,
                          event: {
                            id: selectedEvent.id,
                            eventCode: selectedEvent.eventCode,
                            name: selectedEvent.name,
                            venue: selectedEvent.venue,
                            category: selectedEvent.category,
                            eventDate: selectedEvent.eventDate,
                            ticketPrice: selectedEvent.ticketPrice,
                          },
                        },
                        ...prev.filter((b) => b.eventId !== booking.eventId),
                      ]);
                    }}
                    onRefreshEvents={refreshActiveView}
                  />
                ) : (
                  <div className="border-t border-rule pt-4 flex flex-wrap items-center justify-between gap-4">
                    <p className="text-sm text-ink-2">
                      Sign in or register an account to complete your ticket booking.
                    </p>
                    <button
                      type="button"
                      onClick={() => setPromptAuthEvent(selectedEvent)}
                      className="wf-btn wf-btn--primary"
                    >
                      Book tickets
                    </button>
                  </div>
                )
              }
            />
          )}

          {loading ? (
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
                onClick={() => void loadUpcoming()}
                className="wf-btn wf-btn--secondary"
              >
                Retry request
              </button>
            </div>
          ) : sortedEvents.length === 0 ? (
            <div className="wf-well space-y-3">
              <h2 className="text-lg">
                {isSearchActive ? 'No matching events found' : 'No upcoming events scheduled'}
              </h2>
              <p className="text-sm text-ink-2">
                {isSearchActive
                  ? 'Try adjusting or clearing your search filters to view upcoming events.'
                  : 'No upcoming events are listed right now. Please check back later.'}
              </p>
              {isSearchActive && (
                <button
                  type="button"
                  onClick={() => void handleClearFilters()}
                  className="wf-btn wf-btn--secondary"
                >
                  Reset search
                </button>
              )}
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
                    <th>Availability</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedEvents.map((event) => {
                    const past = isEventPast(event.eventDate);
                    const soldOut = event.availableSeats <= 0;
                    const isSelected = selectedEventId === event.id;
                    const isAlreadyBooked = activeBookingByEventId.has(event.id);
                    return (
                      <tr key={event.id}>
                        <td className="font-medium text-ink">{event.eventCode}</td>
                        <td className="font-extrabold text-ink">{event.name}</td>
                        <td>{event.venue}</td>
                        <td>{event.category}</td>
                        <td>{new Date(event.eventDate).toLocaleDateString()}</td>
                        <td>{event.ticketPrice.toFixed(2)}</td>
                        <td
                          className={`font-extrabold ${
                            past || soldOut ? 'text-error' : 'text-accent'
                          }`}
                        >
                          {past ? 'Past event' : soldOut ? 'Sold out' : `${event.availableSeats} seats`}
                          {isAlreadyBooked && ' (Booked)'}
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => handleSelectEvent(isSelected ? null : event.id)}
                            className="wf-btn wf-btn--secondary"
                          >
                            {isSelected ? 'Hide details' : 'View details'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
    </section>
  );
}
