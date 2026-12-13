import axios from 'axios';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  createAdminEvent,
  updateAdminEvent,
  type AdminEventOverview,
  type CreateAdminEventPayload,
  type UpdateAdminEventPayload,
} from '../services/adminService';

interface AdminEventFormProps {
  mode: 'create' | 'edit';
  initialEvent?: AdminEventOverview | null;
  onCancel: () => void;
  onSaved: (message: string) => Promise<void>;
}

interface EventFormValues {
  eventCode: string;
  name: string;
  description: string;
  venue: string;
  category: string;
  eventDate: string;
  ticketPrice: number;
  totalSeats: number;
  isFeatured: boolean;
}

function toDateTimeLocalValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const offsetMinutes = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offsetMinutes * 60_000);
  return local.toISOString().slice(0, 16);
}

function extractApiError(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return error.response?.data?.error?.message ?? fallback;
  }
  return fallback;
}

export function AdminEventForm({
  mode,
  initialEvent,
  onCancel,
  onSaved,
}: AdminEventFormProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const reservedSeats = initialEvent?.bookedSeats ?? 0;

  const initialLocalDate = useMemo(
    () => (initialEvent ? toDateTimeLocalValue(initialEvent.eventDate) : ''),
    [initialEvent],
  );

  const defaultValues: EventFormValues = useMemo(
    () =>
      initialEvent
        ? {
            eventCode: initialEvent.eventCode,
            name: initialEvent.name,
            description: initialEvent.description ?? '',
            venue: initialEvent.venue,
            category: initialEvent.category,
            eventDate: initialLocalDate,
            ticketPrice: initialEvent.ticketPrice,
            totalSeats: initialEvent.totalSeats,
            isFeatured: initialEvent.isFeatured,
          }
        : {
            eventCode: '',
            name: '',
            description: '',
            venue: '',
            category: '',
            eventDate: '',
            ticketPrice: 0,
            totalSeats: 0,
            isFeatured: false,
          },
    [initialEvent, initialLocalDate],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EventFormValues>({
    defaultValues,
  });

  useEffect(() => {
    reset(defaultValues);
    setServerError(null);
  }, [defaultValues, reset]);

  const onSubmit = async (values: EventFormValues) => {
    setServerError(null);
    const trimmedDescription = values.description.trim();

    try {
      if (mode === 'create') {
        const payload: CreateAdminEventPayload = {
          eventCode: values.eventCode.trim(),
          name: values.name.trim(),
          description: trimmedDescription || null,
          venue: values.venue.trim(),
          category: values.category.trim(),
          eventDate: new Date(values.eventDate).toISOString(),
          ticketPrice: Number(values.ticketPrice),
          availableSeats: Number(values.totalSeats),
          isFeatured: Boolean(values.isFeatured),
        };
        const created = await createAdminEvent(payload);
        await onSaved(`Created event ${created.name} (${created.eventCode}).`);
        return;
      }

      if (!initialEvent) {
        return;
      }

      const payload: UpdateAdminEventPayload = {
        eventCode: values.eventCode.trim(),
        name: values.name.trim(),
        description: trimmedDescription || null,
        venue: values.venue.trim(),
        category: values.category.trim(),
        ticketPrice: Number(values.ticketPrice),
        totalSeats: Number(values.totalSeats),
        isFeatured: Boolean(values.isFeatured),
      };

      if (values.eventDate && values.eventDate !== initialLocalDate) {
        payload.eventDate = new Date(values.eventDate).toISOString();
      }

      const updated = await updateAdminEvent(initialEvent.id, payload);
      await onSaved(`Updated event ${updated.name} (${updated.eventCode}).`);
    } catch (error) {
      setServerError(
        extractApiError(
          error,
          mode === 'create'
            ? 'Could not create event. Please verify inputs and try again.'
            : 'Could not update event. Please verify inputs and try again.',
        ),
      );
    }
  };

  return (
    <section
      aria-label={mode === 'create' ? 'Create event form' : 'Edit event form'}
      className="wf-panel space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <div>
          <h2 className="text-lg font-extrabold text-ink">
            {mode === 'create' ? 'Create new event' : `Edit ${initialEvent?.name ?? 'event'}`}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {mode === 'create'
              ? 'Publish an upcoming event with description, pricing, seat capacity, and featured status.'
              : `Update event details or adjust capacity (currently ${reservedSeats} reserved seats).`}
          </p>
        </div>
        <button type="button" onClick={onCancel} className="wf-btn wf-btn--secondary">
          Close form
        </button>
      </div>

      {serverError && (
        <div role="alert" className="wf-alert wf-alert--error">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" noValidate>
        <div>
          <label htmlFor="admin-event-code" className="block text-xs font-medium text-ink">
            Event code
          </label>
          <input
            id="admin-event-code"
            type="text"
            aria-invalid={Boolean(errors.eventCode)}
            aria-describedby="admin-event-code-msg"
            {...register('eventCode', {
              required: 'Event code is required',
              validate: (val) => val.trim().length > 0 || 'Event code is required',
            })}
            className="wf-input mt-1"
            placeholder="CONF-301"
          />
          <p
            id="admin-event-code-msg"
            className={`wf-field-message ${errors.eventCode ? 'wf-field-message--error' : ''}`}
          >
            {errors.eventCode?.message ?? ''}
          </p>
        </div>

        <div>
          <label htmlFor="admin-event-title" className="block text-xs font-medium text-ink">
            Event title
          </label>
          <input
            id="admin-event-title"
            type="text"
            aria-invalid={Boolean(errors.name)}
            aria-describedby="admin-event-title-msg"
            {...register('name', {
              required: 'Event title is required',
              validate: (val) => val.trim().length > 0 || 'Event title is required',
            })}
            className="wf-input mt-1"
            placeholder="Systems Design Summit"
          />
          <p
            id="admin-event-title-msg"
            className={`wf-field-message ${errors.name ? 'wf-field-message--error' : ''}`}
          >
            {errors.name?.message ?? ''}
          </p>
        </div>

        <div>
          <label htmlFor="admin-event-venue" className="block text-xs font-medium text-ink">
            Venue
          </label>
          <input
            id="admin-event-venue"
            type="text"
            aria-invalid={Boolean(errors.venue)}
            aria-describedby="admin-event-venue-msg"
            {...register('venue', {
              required: 'Venue is required',
              validate: (val) => val.trim().length > 0 || 'Venue is required',
            })}
            className="wf-input mt-1"
            placeholder="Hall A, Bengaluru"
          />
          <p
            id="admin-event-venue-msg"
            className={`wf-field-message ${errors.venue ? 'wf-field-message--error' : ''}`}
          >
            {errors.venue?.message ?? ''}
          </p>
        </div>

        <div>
          <label htmlFor="admin-event-category" className="block text-xs font-medium text-ink">
            Category
          </label>
          <input
            id="admin-event-category"
            type="text"
            aria-invalid={Boolean(errors.category)}
            aria-describedby="admin-event-category-msg"
            {...register('category', {
              required: 'Category is required',
              validate: (val) => val.trim().length > 0 || 'Category is required',
            })}
            className="wf-input mt-1"
            placeholder="Technology"
          />
          <p
            id="admin-event-category-msg"
            className={`wf-field-message ${errors.category ? 'wf-field-message--error' : ''}`}
          >
            {errors.category?.message ?? ''}
          </p>
        </div>

        <div>
          <label htmlFor="admin-event-date" className="block text-xs font-medium text-ink">
            Event date
          </label>
          <input
            id="admin-event-date"
            type="datetime-local"
            aria-invalid={Boolean(errors.eventDate)}
            aria-describedby="admin-event-date-msg"
            {...register('eventDate', {
              required: 'Event date is required',
              validate: (val) => {
                const parsed = new Date(val);
                if (Number.isNaN(parsed.getTime())) {
                  return 'Invalid event date';
                }
                const dateChanged = mode === 'create' || val !== initialLocalDate;
                if (dateChanged && parsed.getTime() <= Date.now()) {
                  return 'Event date must be in the future';
                }
                return true;
              },
            })}
            className="wf-input mt-1"
          />
          <p
            id="admin-event-date-msg"
            className={`wf-field-message ${errors.eventDate ? 'wf-field-message--error' : ''}`}
          >
            {errors.eventDate?.message ?? ''}
          </p>
        </div>

        <div>
          <label htmlFor="admin-event-price" className="block text-xs font-medium text-ink">
            Ticket price
          </label>
          <input
            id="admin-event-price"
            type="number"
            min={0}
            step="0.01"
            aria-invalid={Boolean(errors.ticketPrice)}
            aria-describedby="admin-event-price-msg"
            {...register('ticketPrice', {
              valueAsNumber: true,
              validate: (val) =>
                (Number.isFinite(val) && val >= 0) || 'Ticket price cannot be negative',
            })}
            className="wf-input mt-1"
          />
          <p
            id="admin-event-price-msg"
            className={`wf-field-message ${errors.ticketPrice ? 'wf-field-message--error' : ''}`}
          >
            {errors.ticketPrice?.message ?? ''}
          </p>
        </div>

        <div>
          <label htmlFor="admin-event-total-seats" className="block text-xs font-medium text-ink">
            Total seats
          </label>
          <input
            id="admin-event-total-seats"
            type="number"
            min={mode === 'edit' ? reservedSeats : 0}
            step={1}
            aria-invalid={Boolean(errors.totalSeats)}
            aria-describedby="admin-event-total-seats-msg"
            {...register('totalSeats', {
              valueAsNumber: true,
              validate: {
                nonNegativeInt: (val) =>
                  (Number.isInteger(val) && val >= 0) || 'Total seats must be a non-negative integer',
                aboveReserved: (val) =>
                  mode === 'create' ||
                  val >= reservedSeats ||
                  `Total seats cannot be less than ${reservedSeats} reserved seats`,
              },
            })}
            className="wf-input mt-1"
          />
          <p
            id="admin-event-total-seats-msg"
            className={`wf-field-message ${errors.totalSeats ? 'wf-field-message--error' : ''}`}
          >
            {errors.totalSeats?.message ?? ''}
          </p>
        </div>

        <div className="sm:col-span-2 lg:col-span-2">
          <label htmlFor="admin-event-description" className="block text-xs font-medium text-ink">
            Description
          </label>
          <textarea
            id="admin-event-description"
            rows={2}
            aria-invalid={Boolean(errors.description)}
            aria-describedby="admin-event-description-msg"
            {...register('description', {
              maxLength: {
                value: 2000,
                message: 'Description cannot exceed 2000 characters',
              },
            })}
            className="wf-input mt-1"
            placeholder="Concise summary of agenda, speakers, or seating tier details."
          />
          <p
            id="admin-event-description-msg"
            className={`wf-field-message ${errors.description ? 'wf-field-message--error' : ''}`}
          >
            {errors.description?.message ?? ''}
          </p>
        </div>

        <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 pt-1">
          <input
            id="admin-event-featured"
            type="checkbox"
            {...register('isFeatured')}
            className="h-4 w-4 border border-ink accent-accent"
          />
          <label htmlFor="admin-event-featured" className="text-sm font-medium text-ink">
            Mark as featured event
          </label>
        </div>

        <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="wf-btn wf-btn--secondary">
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className="wf-btn wf-btn--primary">
            {isSubmitting
              ? 'Saving…'
              : mode === 'create'
                ? 'Save event'
                : 'Update event'}
          </button>
        </div>
      </form>
    </section>
  );
}
