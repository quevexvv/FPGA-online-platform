import { useEffect, useRef, useState } from 'react';
import { ApiConnectionError, getApiSessionVersion } from '@/api/client';
import { isTemporaryApiError } from '@/api/errorMessages';
import { getRunSamples, type RunSample } from '@/api/runSamples';
import type { RunStatus } from '@/types';

interface Snapshot {
  key: string;
  items: RunSample[];
  incomplete: boolean;
  error: string | null;
}

const empty: RunSample[] = [];

// Отдельный опрос: короткий этап testing может целиком пройти между двумя ответами /run.
export function useRunSamples(run: RunStatus | null, groupId?: string) {
  const submissionId = run?.submission_id;
  const runId = run?.state === 'running' || run?.state === 'finished' ? run.run_id : null;
  // Переход running → finished не должен сбрасывать курсор после потери связи.
  const running = useRef(false);
  useEffect(() => {
    running.current = run?.state === 'running';
  }, [run?.state]);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const key = JSON.stringify([groupId, submissionId, runId, revision]);

  useEffect(() => {
    if (!submissionId || !runId) return;
    const controller = new AbortController();
    const version = getApiSessionVersion();
    const active = () => !controller.signal.aborted && getApiSessionVersion() === version;
    let timer: number | undefined;
    let items: RunSample[] = [];
    let after = 0;
    let errors = 0;
    let done = false;
    let busy = false;

    async function read(id: string, rid: string) {
      if (!active() || busy || done || document.hidden) return;
      busy = true;
      try {
        const page = await getRunSamples(id, rid, after, groupId, controller.signal);
        if (!active()) return;
        done = page.finished && !page.has_more;
        after = page.next_after;
        if (page.items.length) items = items.concat(page.items);
        // Пустой ответ до окончания проверки ничего не меняет в редакторе.
        if (page.items.length || done || errors) {
          setSnapshot({ key, items, incomplete: done && page.incomplete, error: null });
        }
        errors = 0;
        if (!done) timer = window.setTimeout(poll, page.has_more ? 0 : 200);
      } catch (error) {
        if (!active()) return;
        const invalid = error instanceof ApiConnectionError && error.kind === 'invalid-response';
        const temporary = !invalid && isTemporaryApiError(error);
        errors += 1;
        if (temporary && (running.current || errors <= 3)) {
          // Курсор продвигается только после проверки всей порции.
          timer = window.setTimeout(poll, errors <= 3 ? 500 * 2 ** (errors - 1) : 5000);
          if (errors === 4) {
            setSnapshot({ key, items, incomplete: false, error: 'Нет связи. Повторяем запрос.' });
          }
        } else {
          done = true;
          setSnapshot({
            key,
            items: temporary ? items : [],
            incomplete: false,
            error: invalid ? 'Некорректный ответ со снимками.' : 'Снимки недоступны.',
          });
        }
      } finally {
        busy = false;
      }
    }

    const poll = () => void read(submissionId, runId);
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden) poll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onVisibility);
    poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onVisibility);
    };
  }, [submissionId, runId, groupId, key]);

  const data = snapshot?.key === key ? snapshot : null;
  return {
    items: data?.items ?? empty,
    incomplete: data?.incomplete ?? false,
    error: data?.error ?? null,
    retry: () => setRevision((v) => v + 1),
  };
}
