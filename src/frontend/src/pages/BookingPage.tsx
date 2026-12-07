import React, { useEffect, useState } from 'react';
import { Button, Field, makeStyles, Select, Spinner, tokens } from '@fluentui/react-components';
import { BookingDialog } from '@/components/booking/BookingDialog';
import { SessionCard } from '@/components/booking/SessionCard';
import { SlotGrid } from '@/components/booking/SlotGrid';
import {
  formatBookingDate,
  getTomskToday,
  slotLabel,
  toDateKey,
} from '@/components/booking/bookingTime';
import { mockBoardSession } from '@/components/booking/bookingMock';
import { getBookingLabs } from '@/api/bookings';
import { describeApiError } from '@/api/errorMessages';
import { useBookingSlots } from '@/hooks/useBookingSlots';
import { labLockReason } from '@/components/labs/labLockReason';
import { BookingLab, BookingSlot } from '@/types';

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
    minWidth: '280px',
  },
  notice: {
    margin: 0,
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
  },
});

interface BookingAvailabilityProps {
  lab: BookingLab;
}

// Выбор лабораторной меняет доступные интервалы и сбрасывает прежний выбор.
const BookingAvailability: React.FC<BookingAvailabilityProps> = ({ lab }) => {
  const styles = useStyles();
  const [today] = useState(getTomskToday);
  const { slots, error, retry } = useBookingSlots(toDateKey(today), lab.lab_id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const selectedSlot = slots?.find((slot) => slot.slot_id === selectedId) ?? null;

  const handleIntervalSelect = (date: Date, slot: BookingSlot) => {
    // Пока подключено только чтение расписания.
    setNotice(
      `Выбран интервал ${slotLabel(slot)}, ${formatBookingDate(date)}. Бронь ещё не создана.`,
    );
    setIsDialogOpen(false);
  };

  return (
    <>
      <section aria-labelledby="today-slots-title">
        <h2 id="today-slots-title" className={styles.sectionTitle}>
          Свободные интервалы на {formatBookingDate(today)} (Томск)
        </h2>
        {error ? (
          <div role="alert">
            <p className={styles.notice}>{error}</p>
            <Button onClick={retry}>Повторить</Button>
          </div>
        ) : slots === null ? (
          <Spinner label="Загружаем свободные интервалы..." />
        ) : (
          <SlotGrid slots={slots} selectedId={selectedId} onSelect={setSelectedId} />
        )}

        <div className={styles.actions}>
          <Button
            className={styles.actionButton}
            appearance="primary"
            size="large"
            disabled={!selectedSlot}
            onClick={() => selectedSlot && handleIntervalSelect(today, selectedSlot)}
          >
            Выбрать интервал
          </Button>
          <Button
            className={styles.actionButton}
            appearance="secondary"
            size="large"
            onClick={() => setIsDialogOpen(true)}
          >
            Выбрать другое время
          </Button>
          <p className={styles.notice} aria-live="polite">
            {notice}
          </p>
        </div>
      </section>

      <BookingDialog
        open={isDialogOpen}
        labId={lab.lab_id}
        onOpenChange={setIsDialogOpen}
        onConfirm={handleIntervalSelect}
      />
    </>
  );
};

export const BookingPage: React.FC = () => {
  const styles = useStyles();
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

  return (
    <div className={styles.page}>
      <SessionCard session={mockBoardSession} isDemo />

      {error ? (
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
          {lab ? (
            <BookingAvailability key={lab.lab_id} lab={lab} />
          ) : (
            <p className={styles.notice}>Сейчас нет лабораторных, доступных для бронирования.</p>
          )}
        </>
      )}
    </div>
  );
};
