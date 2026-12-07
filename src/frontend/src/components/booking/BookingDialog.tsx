import React, { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { Dismiss24Regular } from '@fluentui/react-icons';
import { useBookingSlots } from '@/hooks/useBookingSlots';
import { BookingSlot } from '@/types';
import { MonthCalendar } from './MonthCalendar';
import { formatBookingDate, getTomskToday, slotLabel, toDateKey } from './bookingTime';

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
    '@media (max-width: 640px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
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
  },
  chipSelected: {
    fontWeight: '600',
    color: tokens.colorBrandForeground1,
    backgroundColor: tokens.colorStatusSuccessBackground1,
    border: `1px solid ${tokens.colorBrandStroke1}`,
    ':hover': { border: `1px solid ${tokens.colorBrandStroke1}` },
  },
  hint: {
    margin: '6px 0 0',
    fontSize: '12px',
    color: tokens.colorNeutralForeground2,
  },
});

interface BookingDialogContentProps {
  labId: string;
  onConfirm: (date: Date, slot: BookingSlot) => void;
}

// При каждом открытии выбор даты и интервала начинается заново.
const BookingDialogContent: React.FC<BookingDialogContentProps> = ({ labId, onConfirm }) => {
  const styles = useStyles();
  const [today] = useState(getTomskToday);
  const [month, setMonth] = useState(today);
  const [date, setDate] = useState(today);
  const [slotId, setSlotId] = useState<string | null>(null);
  const { slots, error, retry } = useBookingSlots(toDateKey(date), labId);

  const selectedSlot = slots?.find((slot) => slot.slot_id === slotId) ?? null;

  const handleDateSelect = (newDate: Date) => {
    setDate(newDate);
    setSlotId(null);
    retry();
  };

  return (
    <DialogBody>
      <DialogTitle
        action={
          <DialogTrigger action="close">
            <Button appearance="subtle" aria-label="Закрыть" icon={<Dismiss24Regular />} />
          </DialogTrigger>
        }
      >
        Выбор другого времени (Томск)
      </DialogTitle>

      <DialogContent className={styles.content}>
        <MonthCalendar
          month={month}
          selected={date}
          minDate={today}
          onSelect={handleDateSelect}
          onMonthChange={setMonth}
        />

        <div>
          <h3 className={styles.sectionTitle}>Свободные интервалы на {formatBookingDate(date)}</h3>
          {error ? (
            <div role="alert">
              <p className={styles.hint}>{error}</p>
              <Button onClick={retry}>Повторить</Button>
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
                    onClick={() => setSlotId(slot.slot_id)}
                  >
                    {slotLabel(slot)}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </DialogContent>

      <DialogActions>
        <DialogTrigger action="close">
          <Button appearance="secondary">Отмена</Button>
        </DialogTrigger>
        <Button
          appearance="primary"
          disabled={!selectedSlot}
          onClick={() => selectedSlot && onConfirm(date, selectedSlot)}
        >
          Выбрать интервал
        </Button>
      </DialogActions>
    </DialogBody>
  );
};

interface BookingDialogProps {
  open: boolean;
  labId: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (date: Date, slot: BookingSlot) => void;
}

export const BookingDialog: React.FC<BookingDialogProps> = ({
  open,
  labId,
  onOpenChange,
  onConfirm,
}) => {
  const styles = useStyles();

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        {open && <BookingDialogContent labId={labId} onConfirm={onConfirm} />}
      </DialogSurface>
    </Dialog>
  );
};
