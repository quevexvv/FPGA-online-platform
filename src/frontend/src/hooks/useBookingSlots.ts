import { useEffect, useState } from 'react';
import { getBookingSlots } from '@/api/bookings';
import { describeApiError } from '@/api/errorMessages';
import { ApiError } from '@/api/client';
import { labLockReason } from '@/components/labs/labLockReason';
import { BookingSlot } from '@/types';

interface SlotsState {
  requestKey: string;
  slots: BookingSlot[] | null;
  error: string | null;
}

// При изменении дня или работы запрашиваем подходящие свободные интервалы.
export function useBookingSlots(date: string, labId: string | undefined, minute: number) {
  const [state, setState] = useState<SlotsState | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setRevision((v) => v + 1);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const requestKey = `${date}/${labId}/${reloadCount}`;

  useEffect(() => {
    let ignore = false;

    getBookingSlots(date, labId)
      .then((slots) => {
        if (!ignore) setState({ requestKey, slots, error: null });
      })
      .catch((error: unknown) => {
        if (ignore) return;
        const blockedReason =
          error instanceof ApiError &&
          error.status === 409 &&
          (error.message === 'deadline' || error.message === 'previous_lab')
            ? error.message
            : null;
        setState({
          requestKey,
          slots: null,
          error: blockedReason
            ? labLockReason(blockedReason)
            : describeApiError(error, 'Не удалось загрузить свободные интервалы'),
        });
      });

    return () => {
      ignore = true;
    };
  }, [date, labId, requestKey, minute, revision]);

  const current = state?.requestKey === requestKey ? state : null;
  return {
    // Пока обновляется ответ, нельзя выбрать уже прошедшее начало.
    slots:
      current?.slots?.flatMap((slot) => {
        const start = Math.max(Date.parse(slot.starts_at), minute * 60000);
        return start < Date.parse(slot.ends_at)
          ? [{ ...slot, starts_at: new Date(start).toISOString() }]
          : [];
      }) ?? null,
    error: current?.error ?? null,
    retry: () => {
      setState(null);
      setReloadCount((count) => count + 1);
    },
  };
}
