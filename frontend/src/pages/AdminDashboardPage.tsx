import axios from 'axios';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AdminEventForm } from '../components/AdminEventForm';
import { EventDetailsPanel } from '../components/EventDetailsPanel';
import { useAuth } from '../hooks/useAuth';
import {
  addAdminEventSeats,
  deleteAdminEvent,
  getAdminOverview,
  updateAdminEvent,
  type ActivityActionType,
  type AdminEventOverview,
  type AdminOverviewResponse,
} from '../services/adminService';
import { isEventPast } from '../services/eventService';

type StatusFilter = 'ALL' | 'UPCOMING' | 'SOLD_OUT' | 'PAST';
type AdminSortOption =
  | 'date-asc'
  | 'date-desc'
  | 'seats-desc'
  | 'seats-asc'
  | 'occupancy-desc';

const PAGE_SIZE = 6;

const ACTIVITY_LABELS: Record<ActivityActionType, string> = {
  BOOKING_CREATED: 'New booking',
  BOOKING_CANCELLED: 'Cancellation',
  EVENT_CREATED: 'Event created',
  EVENT_UPDATED: 'Event updated',
  SEATS_ADDED: 'Seats added',
};

function getErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return error.response?.data?.error?.message ?? fallback;
  }
  return fallback;
}

function getEventStatusKey(event: AdminEventOverview): Exclude<StatusFilter, 'ALL'> {
  if (isEventPast(event.eventDate)) {
    return 'PAST';
  }
  if (event.availableSeats <= 0) {
    return 'SOLD_OUT';
  }
  return 'UPCOMING';
}

function getEventStatusDisplay(event: AdminEventOverview): { label: string; className: string } {
  const key = getEventStatusKey(event);
  if (key === 'PAST') {
    return { label: 'Past', className: 'text-muted' };
  }
  if (key === 'SOLD_OUT') {
    return { label: 'Sold out', className: 'text-error' };
  }
  return { label: 'Upcoming', className: 'text-ok' };
}

export function AdminDashboardPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  const [addSeatsEventId, setAddSeatsEventId] = useState<string | null>(null);
  const [seatsInput, setSeatsInput] = useState('10');
  const [seatsError, setSeatsError] = useState<string | null>(null);
  const [seatsBusy, setSeatsBusy] = useState(false);

  const [togglingFeaturedId, setTogglingFeaturedId] = useState<string | null>(null);
  const [deleteEventId, setDeleteEventId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Event Management search / filter / sort / pagination state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<AdminSortOption>('date-asc');
  const [currentPage, setCurrentPage] = useState(1);

  const loadOverview = useCallback(async () => {
    if (!isAdmin) {
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getAdminOverview();
      setOverview(data);
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Could not load admin dashboard. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const events = overview?.events ?? [];
  const metrics = overview?.metrics;
  const recentActivity = overview?.recentActivity ?? [];
  const upcomingSchedule = useMemo(
    () =>
      events
        .filter((event) => !isEventPast(event.eventDate))
        .sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime())
        .slice(0, 6),
    [events],
  );

  const filteredAndSortedEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const fromTime = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toTime = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    const filtered = events.filter((event) => {
      if (query) {
        const haystack =
          `${event.name} ${event.eventCode} ${event.venue} ${event.category}`.toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      if (statusFilter !== 'ALL' && getEventStatusKey(event) !== statusFilter) {
        return false;
      }
      const eventTime = new Date(event.eventDate).getTime();
      if (fromTime !== null && !Number.isNaN(fromTime) && eventTime < fromTime) {
        return false;
      }
      if (toTime !== null && !Number.isNaN(toTime) && eventTime > toTime) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'date-desc':
          return new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime();
        case 'seats-desc':
          return b.availableSeats - a.availableSeats;
        case 'seats-asc':
          return a.availableSeats - b.availableSeats;
        case 'occupancy-desc':
          return b.occupancyPercentage - a.occupancyPercentage;
        case 'date-asc':
        default:
          return new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime();
      }
    });

    return filtered;
  }, [events, searchQuery, statusFilter, fromDate, toDate, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedEvents.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEvents = filteredAndSortedEvents.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, fromDate, toDate, sortBy]);

  if (!user) {
    return (
      <section className="wf-panel max-w-xl">
        <h1>Admin sign in required</h1>
        <p className="mt-3 text-sm text-muted">
          Sign in with an administrator account to manage events and inspect platform metrics.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/login" className="wf-btn wf-btn--primary">
            Sign in
          </Link>
          <Link to="/events" className="wf-btn wf-btn--secondary">
            Events
          </Link>
        </div>
      </section>
    );
  }

  if (!isAdmin) {
    return (
      <section className="wf-panel max-w-xl">
        <h1>Admin access required</h1>
        <p className="mt-3 text-sm text-muted">
          Your account ({user.role}) does not have administrator privileges for this workspace.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/events" className="wf-btn wf-btn--primary">
            Browse events
          </Link>
          <Link to="/bookings" className="wf-btn wf-btn--secondary">
            My Bookings
          </Link>
        </div>
      </section>
    );
  }

  const selectedEvent = events.find((item) => item.id === selectedEventId) ?? null;
  const editingEvent = events.find((item) => item.id === editingEventId) ?? null;
  const addSeatsEvent = events.find((item) => item.id === addSeatsEventId) ?? null;
  const deleteEvent = events.find((item) => item.id === deleteEventId) ?? null;

  const metricCards = metrics
    ? [
        { label: 'Total events', value: metrics.totalEvents },
        { label: 'Upcoming events', value: metrics.upcomingEvents },
        { label: 'Total bookings', value: metrics.totalBookings },
        { label: 'Confirmed bookings', value: metrics.confirmedBookings },
        { label: 'Cancelled bookings', value: metrics.cancelledBookings },
        { label: 'Total tickets booked', value: metrics.totalTicketsBooked },
      ]
    : [];

  const handleSavedEvent = async (message: string) => {
    setFormMode(null);
    setEditingEventId(null);
    setActionError(null);
    setActionSuccess(message);
    await loadOverview();
  };

  const handleToggleFeatured = async (event: AdminEventOverview) => {
    if (togglingFeaturedId) {
      return;
    }
    setTogglingFeaturedId(event.id);
    setActionError(null);
    setActionSuccess(null);

    try {
      const nextFeatured = !event.isFeatured;
      await updateAdminEvent(event.id, { isFeatured: nextFeatured });
      setActionSuccess(
        nextFeatured
          ? `Marked ${event.name} as featured.`
          : `Removed ${event.name} from featured events.`,
      );
      await loadOverview();
    } catch (error) {
      setActionError(
        getErrorMessage(error, 'Could not update featured status. Please try again.'),
      );
    } finally {
      setTogglingFeaturedId(null);
    }
  };

  const handleAddSeatsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!addSeatsEvent || seatsBusy) {
      return;
    }
    const qty = Number(seatsInput);
    if (!Number.isInteger(qty) || qty < 1) {
      setSeatsError('Enter a whole number of at least 1 seat.');
      return;
    }

    setSeatsBusy(true);
    setSeatsError(null);
    setActionError(null);
    setActionSuccess(null);

    try {
      const updated = await addAdminEventSeats(addSeatsEvent.id, qty);
      setAddSeatsEventId(null);
      setActionSuccess(
        `Added ${qty} seats to ${updated.name}. Available seats: ${updated.availableSeats}.`,
      );
      await loadOverview();
    } catch (error) {
      setSeatsError(getErrorMessage(error, 'Could not add seats. Please try again.'));
    } finally {
      setSeatsBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteEvent || deleteBusy) {
      return;
    }
    setDeleteBusy(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      await deleteAdminEvent(deleteEvent.id);
      if (selectedEventId === deleteEvent.id) {
        setSelectedEventId(null);
      }
      const deletedName = deleteEvent.name;
      setDeleteEventId(null);
      setActionSuccess(`Deleted event ${deletedName}.`);
      await loadOverview();
    } catch (error) {
      setDeleteEventId(null);
      setActionError(
        getErrorMessage(error, 'Could not delete event. Please check for existing bookings.'),
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() || statusFilter !== 'ALL' || fromDate || toDate,
  );

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <h1>Admin dashboard</h1>
          <p className="mt-2 text-sm text-muted">
            System-wide event capacity, live booking telemetry, activity feed, and inventory controls.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="wf-btn wf-btn--secondary"
          >
            {loading ? 'Refreshing…' : 'Refresh dashboard'}
          </button>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setActionSuccess(null);
              setAddSeatsEventId(null);
              setDeleteEventId(null);
              setEditingEventId(null);
              setFormMode('create');
            }}
            className="wf-btn wf-btn--primary"
          >
            Create event
          </button>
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
        <div
          role="alert"
          className="wf-alert wf-alert--error flex flex-wrap items-center justify-between gap-3"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="wf-btn wf-btn--secondary"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !overview ? (
        <p className="text-sm text-muted">Loading admin overview…</p>
      ) : (
        <>
          {metrics && (
            <section aria-label="Admin metrics overview" className="space-y-3">
              <h2 className="text-base font-extrabold text-ink">Dashboard overview</h2>
              <div className="wf-directory grid sm:grid-cols-2 lg:grid-cols-6">
                {metricCards.map((item) => (
                  <div
                    key={item.label}
                    className="p-4 border-b lg:border-b-0 sm:border-r border-rule last:border-r-0"
                  >
                    <p className="text-xs font-medium text-muted">{item.label}</p>
                    <p className="mt-2 text-2xl font-extrabold text-ink num">{item.value}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section aria-label="Upcoming schedule timeline" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-ink">Upcoming schedule timeline</h2>
              <span className="text-xs text-muted num">
                {upcomingSchedule.length} upcoming {upcomingSchedule.length === 1 ? 'show' : 'shows'}
              </span>
            </div>
            {upcomingSchedule.length === 0 ? (
              <div className="wf-well">
                <p className="text-sm text-muted">
                  No upcoming events scheduled. Create an event to populate the operations timeline.
                </p>
              </div>
            ) : (
              <div className="wf-directory">
                {upcomingSchedule.map((item) => {
                  const itemStatus = getEventStatusDisplay(item);
                  return (
                    <div
                      key={item.id}
                      className="wf-directory-row sm:grid-cols-12 sm:items-center gap-3"
                    >
                      <div className="sm:col-span-3">
                        <p className="text-xs font-extrabold text-ink num">
                          {new Date(item.eventDate).toLocaleDateString()}
                        </p>
                        <p className="text-xs text-muted num">
                          {new Date(item.eventDate).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                      <div className="sm:col-span-5">
                        <p className="font-extrabold text-ink">
                          {item.name}
                          {item.isFeatured && (
                            <span className="ml-2 border border-rule bg-paper-2 px-1.5 py-0.5 text-xs font-medium text-ink">
                              Featured
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted">{item.venue}</p>
                      </div>
                      <div className="sm:col-span-2 text-xs">
                        <span className={`font-extrabold ${itemStatus.className}`}>
                          {itemStatus.label}
                        </span>
                        <p className="text-muted num">
                          {item.availableSeats}/{item.totalSeats} seats left
                        </p>
                      </div>
                      <div className="sm:col-span-2 sm:text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedEventId(item.id)}
                          className="wf-btn wf-btn--secondary"
                        >
                          Inspect
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section aria-label="Recent activity" className="space-y-3">
            <h2 className="text-base font-extrabold text-ink">Recent activity</h2>
            {recentActivity.length === 0 ? (
              <div className="wf-well">
                <p className="text-sm text-muted">
                  No recent activity recorded yet. New bookings, cancellations, and event changes will appear here.
                </p>
              </div>
            ) : (
              <div className="wf-directory">
                {recentActivity.slice(0, 8).map((entry) => (
                  <div
                    key={entry.id}
                    className="wf-directory-row sm:grid-cols-12 sm:items-center gap-3"
                  >
                    <div className="sm:col-span-3">
                      <span className="border border-rule bg-paper-2 px-2 py-0.5 text-xs font-extrabold text-ink">
                        {ACTIVITY_LABELS[entry.actionType]}
                      </span>
                    </div>
                    <p className="sm:col-span-6 text-sm text-ink">{entry.summary}</p>
                    <p className="sm:col-span-3 text-xs text-muted sm:text-right num">
                      {new Date(entry.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {formMode === 'create' && (
            <AdminEventForm
              mode="create"
              onCancel={() => setFormMode(null)}
              onSaved={handleSavedEvent}
            />
          )}

          {formMode === 'edit' && editingEvent && (
            <AdminEventForm
              mode="edit"
              initialEvent={editingEvent}
              onCancel={() => {
                setFormMode(null);
                setEditingEventId(null);
              }}
              onSaved={handleSavedEvent}
            />
          )}

          {addSeatsEvent && (
            <section aria-label="Add seats panel" className="wf-panel space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-ink">
                    Add seats for {addSeatsEvent.name}
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Current available seats: {addSeatsEvent.availableSeats} (total capacity:{' '}
                    {addSeatsEvent.totalSeats}).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddSeatsEventId(null)}
                  className="wf-btn wf-btn--secondary"
                >
                  Cancel
                </button>
              </div>

              {seatsError && (
                <div role="alert" className="wf-alert wf-alert--error">
                  {seatsError}
                </div>
              )}

              <form onSubmit={handleAddSeatsSubmit} className="flex flex-wrap items-end gap-4" noValidate>
                <div className="w-48">
                  <label htmlFor="admin-add-seats-qty" className="block text-xs font-medium text-ink">
                    Seats to add
                  </label>
                  <input
                    id="admin-add-seats-qty"
                    type="number"
                    min={1}
                    step={1}
                    value={seatsInput}
                    onChange={(e) => setSeatsInput(e.target.value)}
                    className="wf-input mt-1"
                  />
                </div>
                <button type="submit" disabled={seatsBusy} className="wf-btn wf-btn--primary">
                  {seatsBusy ? 'Updating…' : 'Confirm seats'}
                </button>
              </form>
            </section>
          )}

          {deleteEvent && (
            <section aria-label="Delete event confirmation" className="wf-panel space-y-4">
              <p className="text-sm text-ink">
                Delete <span className="font-extrabold">{deleteEvent.name}</span> (
                {deleteEvent.eventCode})? Events with existing bookings are preserved by the server
                and will not be deleted.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setDeleteEventId(null)}
                  className="wf-btn wf-btn--secondary"
                >
                  Keep event
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => void handleConfirmDelete()}
                  className="wf-btn wf-btn--primary"
                >
                  {deleteBusy ? 'Deleting…' : 'Confirm delete'}
                </button>
              </div>
            </section>
          )}

          {selectedEvent && (
            <EventDetailsPanel
              event={selectedEvent}
              onClose={() => setSelectedEventId(null)}
              detailsSlot={
                <div className="wf-well grid gap-4 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-xs font-medium text-muted">Total seats</p>
                    <p className="mt-1 font-extrabold text-ink num">{selectedEvent.totalSeats}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted">Booked seats</p>
                    <p className="mt-1 font-extrabold text-ink num">{selectedEvent.bookedSeats}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted">Remaining seats</p>
                    <p className="mt-1 font-extrabold text-ink num">
                      {selectedEvent.availableSeats}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted">Occupancy</p>
                    <p className="mt-1 font-extrabold text-ink num">
                      {selectedEvent.occupancyPercentage}%
                    </p>
                  </div>
                </div>
              }
            />
          )}

          <section aria-label="Event management" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-ink">Event management</h2>
              <p className="text-xs text-muted num">
                Showing {filteredAndSortedEvents.length} of {events.length} events
              </p>
            </div>

            <div className="wf-panel grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="admin-search-events" className="block text-xs font-medium text-ink">
                  Search events
                </label>
                <input
                  id="admin-search-events"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Title, venue, code…"
                  className="wf-input mt-1"
                />
              </div>

              <div>
                <label htmlFor="admin-status-filter" className="block text-xs font-medium text-ink">
                  Status filter
                </label>
                <select
                  id="admin-status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className="wf-input mt-1"
                >
                  <option value="ALL">All statuses</option>
                  <option value="UPCOMING">Upcoming</option>
                  <option value="SOLD_OUT">Sold out</option>
                  <option value="PAST">Past</option>
                </select>
              </div>

              <div>
                <label htmlFor="admin-from-date" className="block text-xs font-medium text-ink">
                  From date
                </label>
                <input
                  id="admin-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="wf-input mt-1"
                />
              </div>

              <div>
                <label htmlFor="admin-to-date" className="block text-xs font-medium text-ink">
                  To date
                </label>
                <input
                  id="admin-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="wf-input mt-1"
                />
              </div>

              <div>
                <label htmlFor="admin-sort-events" className="block text-xs font-medium text-ink">
                  Sort by
                </label>
                <select
                  id="admin-sort-events"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as AdminSortOption)}
                  className="wf-input mt-1"
                >
                  <option value="date-asc">Date (soonest first)</option>
                  <option value="date-desc">Date (latest first)</option>
                  <option value="seats-desc">Availability (most seats)</option>
                  <option value="seats-asc">Availability (fewest seats)</option>
                  <option value="occupancy-desc">Occupancy (highest first)</option>
                </select>
              </div>

              {hasActiveFilters && (
                <div className="sm:col-span-2 lg:col-span-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('ALL');
                      setFromDate('');
                      setToDate('');
                    }}
                    className="wf-btn wf-btn--secondary"
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>

            {filteredAndSortedEvents.length === 0 ? (
              <div className="wf-well">
                <p className="text-sm text-muted">No events match the current filters.</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="wf-table">
                    <thead>
                      <tr>
                        <th>Event title</th>
                        <th>Venue</th>
                        <th>Event date</th>
                        <th>Ticket price</th>
                        <th>Total seats</th>
                        <th>Available seats</th>
                        <th>Booked seats</th>
                        <th>Occupancy</th>
                        <th>Featured</th>
                        <th>Event status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedEvents.map((event) => {
                        const status = getEventStatusDisplay(event);
                        const isViewing = selectedEventId === event.id;
                        const isTogglingFeatured = togglingFeaturedId === event.id;
                        return (
                          <tr key={event.id}>
                            <td className="font-extrabold text-ink">{event.name}</td>
                            <td>{event.venue}</td>
                            <td>{new Date(event.eventDate).toLocaleString()}</td>
                            <td className="num">{event.ticketPrice.toFixed(2)}</td>
                            <td className="num">{event.totalSeats}</td>
                            <td className="num font-medium text-ink">{event.availableSeats}</td>
                            <td className="num">{event.bookedSeats}</td>
                            <td className="num">{event.occupancyPercentage}%</td>
                            <td className="font-medium text-ink">
                              {event.isFeatured ? 'Featured' : 'Standard'}
                            </td>
                            <td className={`font-extrabold ${status.className}`}>{status.label}</td>
                            <td>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEventId(isViewing ? null : event.id)}
                                  className="wf-btn wf-btn--secondary"
                                >
                                  {isViewing ? 'Hide details' : 'View details'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionError(null);
                                    setActionSuccess(null);
                                    setAddSeatsEventId(null);
                                    setDeleteEventId(null);
                                    setFormMode('edit');
                                    setEditingEventId(event.id);
                                  }}
                                  className="wf-btn wf-btn--secondary"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionError(null);
                                    setActionSuccess(null);
                                    setFormMode(null);
                                    setDeleteEventId(null);
                                    setSeatsError(null);
                                    setSeatsInput('10');
                                    setAddSeatsEventId(event.id);
                                  }}
                                  className="wf-btn wf-btn--secondary"
                                >
                                  Add seats
                                </button>
                                <button
                                  type="button"
                                  disabled={isTogglingFeatured}
                                  onClick={() => void handleToggleFeatured(event)}
                                  className="wf-btn wf-btn--secondary"
                                >
                                  {event.isFeatured ? 'Remove featured' : 'Mark featured'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionError(null);
                                    setActionSuccess(null);
                                    setFormMode(null);
                                    setAddSeatsEventId(null);
                                    setDeleteEventId(event.id);
                                  }}
                                  className="wf-btn wf-btn--secondary"
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-4 text-sm">
                    <span className="text-muted num">
                      Page {safePage} of {totalPages}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="wf-btn wf-btn--secondary"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        className="wf-btn wf-btn--secondary"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}
