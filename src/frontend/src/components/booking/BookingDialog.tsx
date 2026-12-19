import React, { useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { Dismiss24Regular } from '@fluentui/react-icons';
import { useBookingSlots } from '@/hooks/useBookingSlots';
import { Booking, BookingCreate, BookingLab, OwnBooking } from '@/types';
import { createBooking, getCurrentBooking, reserveTrial } from '@/api/bookings';
import { ApiError, ApiConnectionError, getApiSessionVersion } from '@/api/client';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import { labLockReason } from '@/components/labs/labLockReason';
import { MonthCalendar } from './MonthCalendar';
import {
  type BookingSuggestion,
  formatBookingDate,
  formatBookingTime,
  getBookingBounds,
  getBookingStart,
  getMaximumDuration,
  getTomskToday,
  slotLabel,
  toDateKey,
} from './bookingTime';

const useStyles = makeStyles({
  surface: {
    maxWidth: '840px',
    width: 'calc(100vw - 32px)',
  },
  // Две колонки: слева календарь, справа время
  content: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
    gap: '24px',
    paddingTop: '8px',
    minHeight: '320px',
    '@media (max-width: 700px)': {
      gridTemplateColumns: 'minmax(0, 1fr)',
      gap: '12px',
      minHeight: 0,
    },
  },
  sectionTitle: {
    margin: '0 0 12px',
    fontSize: '14px',
    fontWeight: '600',
    color: tokens.colorNeutralForeground1,
  },
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    marginBottom: '24px',
  },
  chip: {
    padding: '6px 12px',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    fontFamily: 'inherit',
    fontSize: '13px',
    color: tokens.colorNeutralForeground1,
    cursor: 'pointer',
    ':hover': { border: `1px solid ${tokens.colorNeutralStroke1}` },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}` },
    ':disabled': {
      color: tokens.colorNeutralForegroundDisabled,
      cursor: 'default',
    },
  },
  chipSelected: {
    fontWeight: '600',
    color: tokens.colorBrandForeground1,
    backgroundColor: tokens.colorStatusSuccessBackground1,
    border: `1px solid ${tokens.colorBrandStroke1}`,
    ':hover': { border: `1px solid ${tokens.colorBrandStroke1}` },
  },
  fields: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  error: {
    color: tokens.colorStatusDangerForeground1,
    margin: '12px 0 0',
    fontSize: '14px',
  },
  hint: {
    margin: '6px 0 0',
    fontSize: '12px',
    color: tokens.colorNeutralForeground2,
  },
});

// Проверяем подтверждение создания, прежде чем показать успешный результат.
function matchesReservation(booking: Booking, request: BookingCreate): boolean {
  return (
    typeof booking?.booking_id === 'string' &&
    booking.mine === true &&
    booking.lab_id === request.lab_id &&
    (booking.state === 'reserved' || booking.state === 'active') &&
    Date.parse(booking.starts_at) === Date.parse(request.starts_at) &&
    Date.parse(booking.ends_at) === Date.parse(request.ends_at)
  );
}

function describeBookingError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      switch (error.message) {
        case 'Slot has changed':
        case 'Interval outside available dates':
          return 'Свободный интервал изменился. Выберите время заново.';
        case 'Reservation conflict':
          return 'Интервал уже занят или у вас есть действующая бронь.';
        case 'deadline':
        case 'previous_lab':
          return labLockReason(error.message);
      }
    }
    if (error.status === 422 && error.message === 'Duration outside laboratory limits') {
      return 'Правила длительности изменились. Закройте окно и обновите страницу.';
    }
    if (error.status === 403 && error.message === 'Student role required') {
      return 'Бронировать стенд могут только студенты.';
    }
  }
  return describeApiError(error, 'Не удалось создать бронь');
}

interface BookingDialogContentProps {
  lab: Pick<BookingLab, 'lab_id' | 'min_minutes' | 'max_minutes'>;
  trial?: boolean;
  now: number;
  initialSuggestion: BookingSuggestion | null;
  canBook: boolean;
  isSubmitting: boolean;
  onSubmittingChange: (submitting: boolean) => void;
  onSlotsChanged: () => void;
  onBooked: (booking: OwnBooking) => void;
}

// При каждом открытии выбор даты и интервала начинается заново.
const BookingDialogContent: React.FC<BookingDialogContentProps> = ({
  lab,
  trial,
  now,
  initialSuggestion,
  canBook,
  isSubmitting,
  onSubmittingChange,
  onSlotsChanged,
  onBooked,
}) => {
  const styles = useStyles();
  const today = getTomskToday(now);
  const [chosenDate, setDate] = useState(today);
  const date = chosenDate < today ? today : chosenDate;
  const [slotId, setSlotId] = useState<string | null>(initialSuggestion?.slot_id ?? null);
  const [startInput, setStartInput] = useState<string | null>(
    initialSuggestion ? formatBookingTime(Date.parse(initialSuggestion.starts_at)) : null,
  );
  const [durationInput, setDurationInput] = useState<string | null>(
    initialSuggestion
      ? String(
          (Date.parse(initialSuggestion.ends_at) - Date.parse(initialSuggestion.starts_at)) /
            60_000,
        )
      : null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const pending = useRef(false);
  const {
    slots: intervals,
    error,
    retry,
  } = useBookingSlots(toDateKey(date), trial ? undefined : lab.lab_id, Math.ceil(now / 60000));

  const slots = intervals?.filter((item) => getBookingBounds(item, lab.min_minutes)) ?? null;
  const selectedSlot = slots?.find((slot) => slot.slot_id === slotId) ?? null;
  const bounds = selectedSlot ? getBookingBounds(selectedSlot, lab.min_minutes) : null;
  const startTime = startInput ?? (bounds ? formatBookingTime(bounds.earliest) : '');
  const duration = durationInput ?? String(lab.min_minutes);
  const startsAt = bounds ? getBookingStart(bounds.earliest, startTime) : null;
  const validStart =
    startsAt !== null &&
    bounds !== null &&
    startsAt >= bounds.earliest &&
    startsAt <= bounds.latest;
  const maxDuration =
    selectedSlot && validStart && startsAt !== null
      ? getMaximumDuration(selectedSlot, startsAt, lab.max_minutes)
      : lab.max_minutes;
  const durationMinutes = Number(duration);
  const validDuration =
    Number.isInteger(durationMinutes) &&
    durationMinutes >= lab.min_minutes &&
    durationMinutes <= maxDuration;
  const reservation: BookingCreate | null =
    selectedSlot && validStart && startsAt !== null && validDuration
      ? {
          lab_id: lab.lab_id,
          slot_id: selectedSlot.slot_id,
          starts_at: new Date(startsAt).toISOString(),
          ends_at: new Date(startsAt + durationMinutes * 60_000).toISOString(),
        }
      : null;

  const selectSlot = (id: string | null) => {
    if (id) setDate(date);
    setSlotId(id);
    const slot = slots?.find((item) => item.slot_id === id);
    setStartInput(slot ? formatBookingTime(Date.parse(slot.starts_at)) : null);
    setDurationInput(null);
  };

  const handleDateSelect = (newDate: Date) => {
    setDate(newDate);
    selectSlot(null);
    setSubmitError(null);
    retry();
  };

  const handleBook = async () => {
    if (!reservation || !canBook || pending.current) return;
    pending.current = true;
    const requestVersion = getApiSessionVersion();
    onSubmittingChange(true);
    setSubmitError(null);

    try {
      const booking = await (trial ? reserveTrial(reservation) : createBooking(reservation));
      if (requestVersion !== getApiSessionVersion()) return;
      if (!matchesReservation(booking, reservation)) {
        throw new ApiConnectionError('invalid-response');
      }
      onBooked(booking);
    } catch (err) {
      if (requestVersion !== getApiSessionVersion()) return;
      if (isMutationOutcomeUnknown(err)) {
        // Если POST мог выполниться, проверяем результат чтением своих броней.
        try {
          const confirmed = await getCurrentBooking();
          if (requestVersion !== getApiSessionVersion()) return;
          if (confirmed && matchesReservation(confirmed, reservation)) {
            onBooked(confirmed);
            return;
          }
        } catch {
          // Без подтверждения результат остаётся неизвестным.
        }
        if (requestVersion !== getApiSessionVersion()) return;
        setSubmitError(
          'Не удалось подтвердить создание брони. Она могла сохраниться. Перед новой попыткой проверьте свою бронь.',
        );
        selectSlot(null);
        retry();
        onSlotsChanged();
      } else {
        setSubmitError(describeBookingError(err));
        if (err instanceof ApiError && err.status === 409) {
          selectSlot(null);
          retry();
          onSlotsChanged();
        }
      }
    } finally {
      pending.current = false;
      onSubmittingChange(false);
    }
  };

  return (
    <DialogBody>
      <DialogTitle
        action={
          <DialogTrigger action="close">
            <Button
              appearance="subtle"
              aria-label="Закрыть"
              icon={<Dismiss24Regular />}
              disabled={isSubmitting}
            />
          </DialogTrigger>
        }
      >
        {trial ? 'Бронь для пробного запуска (Томск)' : 'Бронирование стенда (Томск)'}
      </DialogTitle>

      <DialogContent className={styles.content}>
        <MonthCalendar
          month={date}
          selected={date}
          minDate={today}
          disabled={isSubmitting}
          onSelect={handleDateSelect}
          onMonthChange={(month) => handleDateSelect(month < today ? today : month)}
        />

        <div>
          <h3 className={styles.sectionTitle}>Свободные интервалы на {formatBookingDate(date)}</h3>
          {error ? (
            <div role="alert">
              <p className={styles.hint}>{error}</p>
              <Button onClick={retry} disabled={isSubmitting}>
                Повторить
              </Button>
            </div>
          ) : slots === null ? (
            <Spinner size="small" label="Загружаем интервалы..." />
          ) : (
            <div className={styles.chips} role="group" aria-label="Интервалы на выбранный день">
              {slots.length === 0 ? (
                <p className={styles.hint}>На выбранную дату нет свободных интервалов</p>
              ) : (
                slots.map((slot) => (
                  <button
                    key={slot.slot_id}
                    type="button"
                    className={mergeClasses(
                      styles.chip,
                      slot.slot_id === slotId && styles.chipSelected,
                    )}
                    aria-pressed={slot.slot_id === slotId}
                    disabled={isSubmitting}
                    onClick={() => {
                      selectSlot(slot.slot_id);
                      setSubmitError(null);
                    }}
                  >
                    {slotLabel(slot)}
                  </button>
                ))
              )}
            </div>
          )}

          {slotId && slots && !selectedSlot && (
            <p className={styles.hint} role="status">
              Выбранный интервал больше недоступен. Выберите время заново.
            </p>
          )}
          {selectedSlot &&
            (bounds ? (
              <div className={styles.fields}>
                <Field
                  label="Начало брони"
                  hint={`От ${formatBookingTime(bounds.earliest)} до ${formatBookingTime(bounds.latest)}`}
                  validationState={validStart ? 'none' : 'error'}
                  validationMessage={
                    validStart ? undefined : 'Выберите начало в допустимом диапазоне'
                  }
                >
                  <Input
                    type="time"
                    value={startTime}
                    min={formatBookingTime(bounds.earliest)}
                    max={formatBookingTime(bounds.latest)}
                    step={60}
                    disabled={isSubmitting}
                    onChange={(_, data) => setStartInput(data.value)}
                  />
                </Field>
                <Field
                  label="Длительность (мин)"
                  hint={`От ${lab.min_minutes} до ${maxDuration} мин`}
                  validationState={validDuration ? 'none' : 'error'}
                  validationMessage={
                    validDuration ? undefined : 'Укажите допустимое целое число минут'
                  }
                >
                  <Input
                    type="number"
                    value={duration}
                    min={lab.min_minutes}
                    max={maxDuration}
                    step={1}
                    disabled={isSubmitting || !validStart}
                    onChange={(_, data) => setDurationInput(data.value)}
                  />
                </Field>
                {reservation && (
                  <p className={styles.hint}>
                    Время брони: {formatBookingDate(date)}, {slotLabel(reservation)}
                  </p>
                )}
              </div>
            ) : (
              <p className={styles.hint}>
                В интервале недостаточно времени для минимальной длительности брони.
              </p>
            ))}

          {!canBook && (
            <p className={styles.hint}>
              Проверяем вашу бронь. Если проверка не удаётся, закройте окно и обновите данные.
            </p>
          )}

          {submitError && (
            <p className={styles.error} role="alert">
              {submitError}
            </p>
          )}
        </div>
      </DialogContent>

      <DialogActions>
        <DialogTrigger action="close">
          <Button appearance="secondary" disabled={isSubmitting}>
            Отмена
          </Button>
        </DialogTrigger>
        <Button
          appearance="primary"
          disabled={!reservation || !canBook || isSubmitting}
          onClick={handleBook}
        >
          {isSubmitting ? 'Бронируем...' : 'Забронировать'}
        </Button>
      </DialogActions>
    </DialogBody>
  );
};

interface BookingDialogProps {
  open: boolean;
  lab: Pick<BookingLab, 'lab_id' | 'min_minutes' | 'max_minutes'>;
  trial?: boolean;
  now: number;
  initialSuggestion: BookingSuggestion | null;
  canBook: boolean;
  onOpenChange: (open: boolean) => void;
  onSlotsChanged: () => void;
  onBooked: (booking: OwnBooking) => void;
}

export const BookingDialog: React.FC<BookingDialogProps> = ({
  open,
  lab,
  trial,
  now,
  initialSuggestion,
  canBook,
  onOpenChange,
  onSlotsChanged,
  onBooked,
}) => {
  const styles = useStyles();
  const [isSubmitting, setIsSubmitting] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!isSubmitting) onOpenChange(data.open);
      }}
    >
      <DialogSurface className={styles.surface}>
        {open && (
          <BookingDialogContent
            lab={lab}
            trial={trial}
            now={now}
            initialSuggestion={initialSuggestion}
            canBook={canBook}
            isSubmitting={isSubmitting}
            onSubmittingChange={setIsSubmitting}
            onSlotsChanged={onSlotsChanged}
            onBooked={onBooked}
          />
        )}
      </DialogSurface>
    </Dialog>
  );
};
