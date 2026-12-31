import { useEffect, useState } from 'react';
import { ApiError, getApiSessionVersion } from '@/api/client';
import { describeApiError, isTemporaryApiError } from '@/api/errorMessages';
import { getSubmissionRun } from '@/api/submissions';
import { RunStatus } from '@/types';

// Через сколько повторить запрос, если сервер не ответил
const RETRY_DELAY_MS = 5000;

interface RunStatusState {
  submissionId: string | null; // к какой отправке относятся данные ниже
  run: RunStatus | null;
  // Сервер не ответил: показываем последний известный статус и пробуем снова
  isConnectionLost: boolean;
  // Ошибка, после которой спрашивать дальше бессмысленно
  error: string | null;
}

function emptyState(submissionId: string | null): RunStatusState {
  return { submissionId, run: null, isConnectionLost: false, error: null };
}

// Следит за проверкой отправленного решения: спрашивает сервер, пока проверка идёт.
// submissionId = null — следить не за чем (решение ещё не отправляли)
export function useRunStatus(submissionId: string | null) {
  const [state, setState] = useState<RunStatusState>(() => emptyState(null));

  useEffect(() => {
    if (!submissionId) return;

    let stopped = false;
    let loading = false;
    const version = getApiSessionVersion();
    const active = () => !stopped && version === getApiSessionVersion();
    let timerId: number | undefined;

    let done = false;
    const poll = async () => {
      if (!active() || done || document.hidden || loading) return;
      window.clearTimeout(timerId);
      loading = true;
      try {
        const data = await getSubmissionRun(submissionId);
        if (!active()) return;
        setState({ submissionId, run: data, isConnectionLost: false, error: null });

        // Пока проверка в очереди или идёт, спрашиваем снова через столько, сколько сказал сервер.
        // finished и not_started — конечные состояния, опрос заканчивается
        if (data.state === 'queued' || data.state === 'running') {
          timerId = window.setTimeout(poll, Math.max(1, data.poll_after_seconds ?? 3) * 1000);
        } else done = true;
      } catch (err) {
        if (!active()) return;
        const temporary = isTemporaryApiError(err);
        const message =
          err instanceof ApiError && err.status === 404
            ? 'Отправка не найдена'
            : describeApiError(err, 'Не удалось получить статус проверки');
        // При потере доступа снимаем старый статус и прекращаем загрузку логов и снимков.
        done = !temporary;
        setState((prev) => ({
          ...(temporary && prev.submissionId === submissionId ? prev : emptyState(submissionId)),
          isConnectionLost: temporary,
          error: temporary ? null : message,
        }));
        if (temporary) timerId = window.setTimeout(poll, RETRY_DELAY_MS);
      } finally {
        loading = false;
      }
    };

    const resume = () => {
      if (document.hidden) window.clearTimeout(timerId);
      else void poll();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    void poll();

    // Ушли со страницы или отправили новое решение — прекращаем опрос старого
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      window.clearTimeout(timerId);
    };
  }, [submissionId]);

  // Пока по новой отправке ответа нет, данные старой не показываем
  const current = state.submissionId === submissionId ? state : emptyState(submissionId);
  return { run: current.run, isConnectionLost: current.isConnectionLost, error: current.error };
}
