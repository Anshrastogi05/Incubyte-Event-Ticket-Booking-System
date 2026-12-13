import axios from 'axios';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AdminEventForm } from '../components/AdminEventForm';
import { EventDetailsPanel } from '../components/EventDetailsPanel';
import { useAuth } from '../hooks/useAuth';
import {
  addAdminEventSeats,
  deleteAdminEvent,
  getAdminOverview,
  type AdminEventOverview,
  type AdminOverviewResponse,
} from '../services/adminService';
import { isEventPast } from '../services/eventService';

function getErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return error.response?.data?.error?.message ?? fallback;
  }
  return fallback;
}

function getEventStatus(event: AdminEventOverview): { label: string; className: string } {
  if (isEventPast(event.eventDate)) {
    return { label: 'Past', className: 'text-muted' };
  }
  if (event.availableSeats <= 0) {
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

  const [deleteEventId, setDeleteEventId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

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

  const events = overview?.events ?? [];
  const metrics = overview?.metrics;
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

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <h1>Admin dashboard</h1>
          <p className="mt-2 text-sm text-muted">
            System-wide event capacity, booking metrics, and event inventory controls.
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
                <div className="wf-well grid gap-4 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-xs font-medium text-muted">Total seats</p>
                    <p className="mt-1 font-extrabold text-ink num">{selectedEvent.totalSeats}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted">Confirmed tickets</p>
                    <p className="mt-1 font-extrabold text-ink num">
                      {selectedEvent.confirmedTickets}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted">Remaining seats</p>
                    <p className="mt-1 font-extrabold text-ink num">
                      {selectedEvent.availableSeats}
                    </p>
                  </div>
                </div>
              }
            />
          )}

          <section aria-label="Event management" className="space-y-3">
            <h2 className="text-base font-extrabold text-ink">Event management</h2>
            {events.length === 0 ? (
              <div className="wf-panel">
                <p className="text-sm text-muted">No events found in the database.</p>
              </div>
            ) : (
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
                      <th>Event status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((event) => {
                      const status = getEventStatus(event);
                      const isViewing = selectedEventId === event.id;
                      return (
                        <tr key={event.id}>
                          <td className="font-extrabold text-ink">{event.name}</td>
                          <td>{event.venue}</td>
                          <td>{new Date(event.eventDate).toLocaleString()}</td>
                          <td className="num">{event.ticketPrice.toFixed(2)}</td>
                          <td className="num">{event.totalSeats}</td>
                          <td className="num font-medium text-ink">{event.availableSeats}</td>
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
            )}
          </section>
        </>
      )}
    </section>
  );
}

