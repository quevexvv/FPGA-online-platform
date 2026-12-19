import { useEffect, useRef, useState } from 'react';
import { getCurrentBooking, isCurrentBooking } from '@/api/bookings';
import { getApiSessionVersion } from '@/api/client';
import { describeApiError } from '@/api/errorMessages';
import { OwnBooking } from '@/types';

const REFRESH_MS = 10_000;

interface BookingState {
  booking: OwnBooking | null;
  error: string | null;
  isLoaded: boolean;
}

export function useCurrentBooking() {
  const [state, setState] = useState<BookingState>({
    booking: null,
    error: null,
    isLoaded: false,
  });
  const [reloadCount, setReloadCount] = useState(0);
  const [isChecking, setIsChecking] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    let stopped = false;
    let running = false;
    let timerId: number | undefined;
    const version = generation.current;
    const sessionVersion = getApiSessionVersion();
    const isCurrent = () =>
      !stopped && generation.current === version && sessionVersion === getApiSessionVersion();

    const poll = async () => {
      if (!isCurrent() || running) return;
      running = true;
      window.clearTimeout(timerId);
      try {
        const booking = await getCurrentBooking();
        if (isCurrent()) setState({ booking, error: null, isLoaded: true });
      } catch (error) {
        if (isCurrent()) {
          // При сбое сохраняем последнюю известную бронь, но не разрешаем новые операции.
          setState((previous) => ({
            ...previous,
            error: describeApiError(error, 'Не удалось проверить свою бронь'),
          }));
        }
      } finally {
        running = false;
        if (isCurrent()) {
          setIsChecking(false);
          timerId = window.setTimeout(poll, REFRESH_MS);
        }
      }
    };

    const onFocus = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    void poll();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      stopped = true;
      window.clearTimeout(timerId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [reloadCount]);

  const refresh = () => {
    // Запоздавший GET не должен перезаписать результат создания или отмены.
    generation.current += 1;
    setIsChecking(true);
    setReloadCount((count) => count + 1);
  };

  const accept = (booking: OwnBooking) => {
    setState({
      booking: isCurrentBooking(booking) ? booking : null,
      error: null,
      isLoaded: true,
    });
    refresh();
  };

  return { ...state, isChecking, refresh, accept };
}
