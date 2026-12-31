import { useCallback, useEffect, useRef, useState } from 'react';
import { getBoardStatus } from '@/api/board';
import { getApiSessionVersion } from '@/api/client';
import { describeApiError, isTemporaryApiError } from '@/api/errorMessages';
import { BoardStatus } from '@/types';

// Частота обновления интерфейса, не срок доступности стенда.
const REFRESH_MS = 10_000;

// Привязка серверного времени к монотонным часам браузера.
export interface ServerClock {
  serverTimeAtReceipt: number;
  receivedAt: number;
}

interface BoardStatusState {
  status: BoardStatus | null;
  clock: ServerClock | null;
  error: string | null;
}

export function useBoardStatus() {
  const [state, setState] = useState<BoardStatusState>({ status: null, clock: null, error: null });
  const [reloadCount, setReloadCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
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
      let shouldRetry = true;

      try {
        const startedAt = performance.now();
        const status = await getBoardStatus();
        const receivedAt = performance.now();

        if (isCurrent()) {
          setState({
            status,
            clock: {
              // Приблизительно учитываем задержку запроса. Часы ОС не участвуют.
              serverTimeAtReceipt: Date.parse(status.server_time) + (receivedAt - startedAt) / 2,
              receivedAt,
            },
            error: null,
          });
        }
      } catch (error) {
        shouldRetry = isTemporaryApiError(error);
        if (isCurrent()) {
          // Не показываем старый статус платы как актуальный после потери связи.
          setState((previous) => ({
            status: null,
            clock: previous.clock,
            error: describeApiError(error, 'Не удалось получить состояние стенда'),
          }));
        }
      } finally {
        running = false;
        if (isCurrent()) {
          setIsRefreshing(false);
          if (shouldRetry) timerId = window.setTimeout(poll, REFRESH_MS);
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

  const refresh = useCallback(() => {
    // После создания/отмены брони старый GET не должен перезаписать новый статус.
    generation.current += 1;
    setIsRefreshing(true);
    setReloadCount((count) => count + 1);
  }, []);

  return { ...state, isRefreshing, refresh };
}

// Та же опора времени, что у таймера сессии, в том числе после возврата на вкладку.
export function useServerNow(clock: ServerClock | null) {
  const [tick, setTick] = useState(() => performance.now());
  useEffect(() => {
    const update = () => setTick(performance.now());
    const timer = window.setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return clock ? clock.serverTimeAtReceipt + Math.max(0, tick - clock.receivedAt) : null;
}
