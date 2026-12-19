import React, { useEffect, useState } from 'react';
import { Button, Field, makeStyles, Select, Spinner, tokens } from '@fluentui/react-components';
import { BoardSchedule } from '@/components/booking/BoardSchedule';
import { BookingDialog } from '@/components/booking/BookingDialog';
import { SessionCard } from '@/components/booking/SessionCard';
import { MyBookingCard } from '@/components/booking/MyBookingCard';
import { SlotGrid } from '@/components/booking/SlotGrid';
import {
  bookingLabel,
  type BookingSuggestion,
  getBookingSuggestions,
  formatBookingDate,
  getTomskToday,
  toDateKey,
} from '@/components/booking/bookingTime';
import { getBookingLabs } from '@/api/bookings';
import { describeApiError } from '@/api/errorMessages';
import { useBoardStatus, useServerNow } from '@/hooks/useBoardStatus';
import { useCurrentBooking } from '@/hooks/useCurrentBooking';
import { useBookingSlots } from '@/hooks/useBookingSlots';
import { labLockReason } from '@/components/labs/labLockReason';
import { OwnBooking, BookingLab } from '@/types';
import { useAuth } from '@/auth/AuthContext';

const useStyles = makeStyles({
  page: {
    height: '100%',
    boxSizing: 'border-box',
    padding: '16px',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '32px',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  labPicker: {
    maxWidth: '520px',
  },
  sectionTitle: {
    margin: '0 0 20px',
    fontSize: '18px',
    fontWeight: '700',
    color: tokens.colorNeutralForeground1,
  },
  actions: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: '16px',
    marginTop: '32px',
  },
  actionButton: {
    minWidth: 'min(280px, 100%)',
  },
  error: {
    margin: 0,
    fontSize: '14px',
    color: tokens.colorStatusDangerForeground1,
  },
  notice: {
    margin: 0,
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
  },
});

interface BookingAvailabilityProps {
  now: number;
  lab: BookingLab;
  canBook: boolean;
  onBooked: (booking: OwnBooking) => void;
  onConflict: () => void;
}

// Выбор лабораторной меняет доступные интервалы и сбрасывает прежний выбор.
const BookingAvailability: React.FC<BookingAvailabilityProps> = ({
  lab,
  now,
  canBook,
  onBooked,
  onConflict,
}) => {
  const styles = useStyles();
  const { user } = useAuth();
  const today = getTomskToday(now);
  const minute = Math.ceil(now / 60000);
  const { slots, error, retry } = useBookingSlots(toDateKey(today), lab.lab_id, minute);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [initialSuggestion, setInitialSuggestion] = useState<BookingSuggestion | null>(null);
  const suggestions = getBookingSuggestions(slots ?? [], lab.min_minutes, lab.max_minutes);
  const selectedSlot = suggestions.find((slot) => slot.id === selectedId) ?? null;
  const allowed = canBook && user?.role === 'student';

  const openDialog = (suggestion: BookingSuggestion | null) => {
    if (!allowed) return;
    setInitialSuggestion(suggestion);
    setIsDialogOpen(true);
  };

  const handleBooked = (booking: OwnBooking) => {
    setSelectedId(null);
    setIsDialogOpen(false);
    onBooked(booking);
  };

  const handleSlotsChanged = () => {
    retry();
    onConflict();
  };

  return (
    <>
      <section aria-labelledby="today-slots-title">
        <h2 id="today-slots-title" className={styles.sectionTitle}>
          Ближайшее свободное время на {formatBookingDate(today)} (Томск)
        </h2>
        {error ? (
          <div role="alert">
            <p className={styles.notice}>{error}</p>
            <Button onClick={retry}>Повторить</Button>
          </div>
        ) : slots === null ? (
          <Spinner label="Загружаем свободные интервалы..." />
        ) : (
          <SlotGrid
            slots={suggestions}
            selectedId={selectedId}
            onSelect={setSelectedId}
            disabled={!allowed}
          />
        )}

        <div className={styles.actions}>
          <Button
            className={styles.actionButton}
            appearance="primary"
            size="large"
            disabled={!selectedSlot || !allowed}
            onClick={() => selectedSlot && openDialog(selectedSlot)}
          >
            Забронировать слот
          </Button>
          <Button
            className={styles.actionButton}
            appearance="secondary"
            size="large"
            disabled={!allowed}
            onClick={() => openDialog(null)}
          >
            Выбрать другое время
          </Button>
          {user?.role !== 'student' && (
            <p className={styles.notice}>Бронировать стенд могут только студенты.</p>
          )}
        </div>
      </section>

      <BookingDialog
        open={isDialogOpen}
        now={now}
        lab={lab}
        initialSuggestion={initialSuggestion}
        canBook={allowed}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setSelectedId(null);
            retry();
            onConflict();
          }
        }}
        onSlotsChanged={handleSlotsChanged}
        onBooked={handleBooked}
      />
    </>
  );
};

export const BookingPage: React.FC = () => {
  const styles = useStyles();
  const own = useCurrentBooking();
  const board = useBoardStatus();
  const now = useServerNow(board.clock);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const [labs, setLabs] = useState<BookingLab[] | null>(null);
  const [labId, setLabId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let ignore = false;
    getBookingLabs()
      .then((data) => {
        if (ignore) return;
        setLabs(data);
        setLabId((previous) =>
          data.some((lab) => lab.lab_id === previous && lab.blocked_reason === null)
            ? previous
            : (data.find((lab) => lab.blocked_reason === null)?.lab_id ?? ''),
        );
      })
      .catch((err: unknown) => {
        if (!ignore) setError(describeApiError(err, 'Не удалось загрузить лабораторные'));
      });
    return () => {
      ignore = true;
    };
  }, [reloadCount]);

  const lab = labs?.find((item) => item.lab_id === labId && item.blocked_reason === null);

  const retryLabs = () => {
    setLabs(null);
    setError(null);
    setReloadCount((count) => count + 1);
  };

  const handleBookingChanged = (booking: OwnBooking) => {
    own.accept(booking);
    board.refresh();
    setNotice({
      message:
        booking.state === 'cancelled'
          ? 'Бронь отменена.'
          : booking.state === 'active'
            ? 'Присутствие подтверждено.'
            : `Бронь создана: ${bookingLabel(booking)}`,
      error: false,
    });
  };

  const handleBookingError = (message: string) => {
    setNotice({ message, error: true });
    own.refresh();
    board.refresh();
  };

  return (
    <div className={styles.page}>
      <SessionCard
        status={board.status}
        clock={board.clock}
        error={board.error}
        isRefreshing={board.isRefreshing}
        onRetry={board.refresh}
      />

      {notice && (
        <p
          className={notice.error ? styles.error : styles.notice}
          role={notice.error ? 'alert' : 'status'}
        >
          {notice.message}
        </p>
      )}
      {own.error && (
        <div role="alert">
          <p className={styles.error}>{own.error}</p>
          <Button onClick={own.refresh} disabled={own.isChecking}>
            Повторить
          </Button>
        </div>
      )}
      {own.booking ? (
        <MyBookingCard
          key={own.booking.booking_id}
          booking={own.booking}
          now={now}
          labTitle={labs?.find((item) => item.lab_id === own.booking?.lab_id)?.title}
          disabled={own.isChecking || own.error !== null}
          onChanged={handleBookingChanged}
          onError={handleBookingError}
        />
      ) : !own.isLoaded ? (
        !own.error && <Spinner label="Проверяем вашу бронь..." />
      ) : error ? (
        <div role="alert">
          <p className={styles.notice}>{error}</p>
          <Button onClick={retryLabs}>Повторить</Button>
        </div>
      ) : labs === null ? (
        <Spinner label="Загружаем лабораторные..." />
      ) : (
        <>
          <Field
            className={styles.labPicker}
            label="Лабораторная работа"
            hint={
              lab
                ? `Длительность брони: от ${lab.min_minutes} до ${lab.max_minutes} мин`
                : undefined
            }
          >
            <Select value={labId} onChange={(_, data) => setLabId(data.value)} disabled={!lab}>
              {!lab && <option value="">Нет доступных лабораторных</option>}
              {labs.map((item) => (
                <option
                  key={item.lab_id}
                  value={item.lab_id}
                  disabled={item.blocked_reason !== null}
                >
                  {item.title}
                  {item.blocked_reason && ` — ${labLockReason(item.blocked_reason)}`}
                </option>
              ))}
            </Select>
          </Field>
          {now === null ? (
            <p role="status">Ожидаем время сервера для загрузки календаря.</p>
          ) : lab ? (
            <BookingAvailability
              now={now}
              key={lab.lab_id}
              lab={lab}
              canBook={!own.error && !own.isChecking}
              onBooked={handleBookingChanged}
              onConflict={own.refresh}
            />
          ) : (
            <p className={styles.notice}>Сейчас нет лабораторных, доступных для бронирования.</p>
          )}
        </>
      )}
      {now !== null && (
        <BoardSchedule today={toDateKey(getTomskToday(now))} bookingId={own.booking?.booking_id} />
      )}
    </div>
  );
};
