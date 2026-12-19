import React, { useRef, useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useNavigate } from 'react-router';
import { cancelBooking, checkInBooking } from '@/api/bookings';
import { ApiError, getApiSessionVersion } from '@/api/client';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import { OwnBooking } from '@/types';
import { bookingLabel } from './bookingTime';

const useStyles = makeStyles({
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    padding: '24px',
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  heading: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  title: {
    margin: 0,
    fontSize: '18px',
    fontWeight: '700',
  },
  description: {
    margin: 0,
    color: tokens.colorNeutralForeground2,
  },
  time: {
    margin: 0,
    fontSize: '20px',
    fontWeight: '600',
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
});

type BookingAction = 'cancel' | 'check-in';

function actionError(error: unknown, action: BookingAction): string {
  if (isMutationOutcomeUnknown(error)) {
    return 'Не удалось подтвердить результат операции. Проверяем состояние брони на сервере.';
  }
  if (error instanceof ApiError && error.status === 409) {
    if (error.message === 'Booking has already started') {
      return 'Бронь уже началась. Отменить её нельзя.';
    }
    if (error.message === 'Check-in unavailable') {
      return 'Подтверждение присутствия сейчас недоступно. Статус брони будет обновлён.';
    }
  }
  return describeApiError(
    error,
    action === 'cancel' ? 'Не удалось отменить бронь' : 'Не удалось подтвердить присутствие',
  );
}

interface MyBookingCardProps {
  now: number | null;
  booking: OwnBooking;
  labTitle: string | undefined;
  trial?: boolean;
  disabled: boolean;
  onChanged: (booking: OwnBooking) => void;
  onError: (message: string) => void;
}

export const MyBookingCard: React.FC<MyBookingCardProps> = ({
  booking,
  now,
  labTitle,
  trial,
  disabled,
  onChanged,
  onError,
}) => {
  const styles = useStyles();
  const navigate = useNavigate();

  const [action, setAction] = useState<BookingAction | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pending = useRef(false);

  const startsAt = Date.parse(booking.starts_at);
  const endsAt = Date.parse(booking.ends_at);
  const active = booking.state === 'active';
  const hasStarted = now !== null && now >= startsAt;
  const hasEnded = now !== null && now >= endsAt;
  // По времени определяем только доступность кнопок; статус и окно check-in подтверждает API.
  const canCancel = now !== null && booking.state === 'reserved' && !hasStarted;
  const canCheckIn = booking.state === 'reserved' && hasStarted && !hasEnded;
  const busy = disabled || action !== null;

  const handleAction = async (nextAction: BookingAction) => {
    if (pending.current || busy || (nextAction === 'cancel' ? !canCancel : !canCheckIn)) return;
    pending.current = true;
    setAction(nextAction);
    const version = getApiSessionVersion();

    try {
      const updated = await (nextAction === 'cancel'
        ? cancelBooking(booking.booking_id)
        : checkInBooking(booking.booking_id));
      if (version === getApiSessionVersion()) onChanged(updated);
    } catch (error) {
      if (version === getApiSessionVersion()) onError(actionError(error, nextAction));
    } finally {
      pending.current = false;
      setAction(null);
      setConfirmOpen(false);
    }
  };

  return (
    <section className={styles.card} aria-labelledby="my-booking-title">
      <div className={styles.heading}>
        <h2 id="my-booking-title" className={styles.title}>
          Моя бронь
        </h2>
        <Badge appearance="tint" color={active ? 'success' : 'informative'}>
          {now === null || hasEnded
            ? 'Уточняем статус'
            : active
              ? 'Активна'
              : hasStarted
                ? 'Ожидает подтверждения'
                : 'Предстоящая'}
        </Badge>
      </div>
      <p className={styles.description}>{labTitle ?? 'Забронированная лабораторная работа'}</p>
      <p className={styles.time}>{bookingLabel(booking)}</p>
      <p className={styles.description}>
        {now === null || hasEnded
          ? 'Ожидаем обновления состояния брони.'
          : active
            ? 'Присутствие подтверждено. Бронь активна.'
            : hasStarted
              ? 'Время брони наступило. Подтвердите присутствие.'
              : 'Подтверждение присутствия станет доступно после начала брони.'}
      </p>
      <div className={styles.actions}>
        {canCancel && (
          <Button appearance="secondary" disabled={busy} onClick={() => setConfirmOpen(true)}>
            Отменить бронь
          </Button>
        )}
        {canCheckIn && (
          <Button
            appearance="primary"
            disabled={busy}
            onClick={() => void handleAction('check-in')}
          >
            {action === 'check-in' ? 'Подтверждаем...' : 'Подтвердить присутствие'}
          </Button>
        )}
        {!trial && now !== null && active && !hasEnded && (
          <Button
            appearance="primary"
            disabled={busy}
            onClick={() => navigate(`/workspace/${booking.lab_id}`)}
          >
            Перейти к работе
          </Button>
        )}
      </div>
      <Dialog
        open={confirmOpen}
        onOpenChange={(_, data) => {
          if (!pending.current) setConfirmOpen(data.open);
        }}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Отменить бронь?</DialogTitle>
            <DialogContent>
              {bookingLabel(booking)} снова станет доступно для бронирования. Отменить бронь можно
              только до её начала.
            </DialogContent>
            <DialogActions>
              <DialogTrigger action="close">
                <Button appearance="secondary" disabled={action !== null}>
                  Оставить бронь
                </Button>
              </DialogTrigger>
              <Button
                appearance="primary"
                disabled={busy || !canCancel}
                onClick={() => void handleAction('cancel')}
              >
                {action === 'cancel' ? 'Отменяем...' : 'Отменить бронь'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </section>
  );
};
