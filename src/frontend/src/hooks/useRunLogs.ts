import { useEffect, useState } from 'react';
import { ApiError, getApiSessionVersion } from '@/api/client';
import { describeApiError, isTemporaryApiError } from '@/api/errorMessages';
import { getSubmissionLogs } from '@/api/submissions';
import { RunLogs, RunStatus } from '@/types';

const RETRY_DELAY_MS = 5000;

interface LogsState {
  submissionId: string | null;
  runId: string | null;
  logs: RunLogs | null;
  isFinal: boolean;
  error: string | null;
  isRetrying: boolean;
}

function emptyState(submissionId: string | null, runId: string | null): LogsState {
  return { submissionId, runId, logs: null, isFinal: false, error: null, isRetrying: false };
}

export interface RunLogsView {
  logs: RunLogs | null;
  isLoading: boolean;
  error: string | null;
  isRetrying: boolean;
  retry: () => void;
}

// Опрос журналов не блокирует обновление статуса и результатов проверки.
export function useRunLogs(run: RunStatus | null, readLogs = getSubmissionLogs): RunLogsView {
  const submissionId = run?.submission_id ?? null;
  const runId = run?.run_id ?? null;
  const isActive = run?.state === 'queued' || run?.state === 'running';
  const delay = isActive ? Math.max(1, run.poll_after_seconds ?? 3) * 1000 : null;
  const [state, setState] = useState<LogsState>(() => emptyState(null, null));
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!submissionId || !runId) return;

    let stopped = false;
    let timerId: number | undefined;
    const version = getApiSessionVersion();
    const isCurrent = () => !stopped && version === getApiSessionVersion();

    const poll = async () => {
      if (!isCurrent()) return;
      try {
        const logs = await readLogs(submissionId);
        if (!isCurrent()) return;
        // /logs возвращает последнюю проверку отправки. Не смешиваем разные run_id.
        if (logs.run_id !== runId) {
          throw new ApiError(409, 'Run changed');
        }
        setState({
          submissionId,
          runId,
          logs,
          isFinal: delay === null,
          error: null,
          isRetrying: false,
        });
        // Сервер отдаёт снимок журнала целиком (хвост), а не новые строки.
        if (delay !== null) timerId = window.setTimeout(poll, delay);
      } catch (error) {
        if (!isCurrent()) return;
        const temporary = isTemporaryApiError(error);
        setState((prev) => ({
          ...(prev.submissionId === submissionId && prev.runId === runId
            ? prev
            : emptyState(submissionId, runId)),
          error: describeApiError(error, 'Не удалось получить журналы проверки'),
          isRetrying: temporary,
        }));
        if (temporary) timerId = window.setTimeout(poll, RETRY_DELAY_MS);
      }
    };

    // При переходе в finished delay становится null:
    // сразу запрашиваем финальные журналы и прекращаем обычный опрос.
    void poll();
    return () => {
      stopped = true;
      window.clearTimeout(timerId);
    };
  }, [submissionId, runId, delay, reloadCount, readLogs]);

  const current =
    state.submissionId === submissionId && state.runId === runId
      ? state
      : emptyState(submissionId, runId);

  const retry = () => {
    setState((prev) => ({ ...prev, error: null, isRetrying: false }));
    setReloadCount((count) => count + 1);
  };

  return {
    logs: current.logs,
    isLoading: !!runId && !current.error && (!current.logs || (!isActive && !current.isFinal)),
    error: current.error,
    isRetrying: current.isRetrying,
    retry,
  };
}
