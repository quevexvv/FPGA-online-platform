import { useEffect, useState } from 'react';
import { describeApiError, isTemporaryApiError } from '@/api/errorMessages';
import { getHistoryPage } from '@/api/submissions';
import { HistoryPageData } from '@/types';

export const PAGE_SIZE = 20;
interface HistoryState {
  page: number;
  data: HistoryPageData | null;
  error: string | null;
}

// На странице истории достаточно одного запроса. Для активных проверок обновляем
// только видимую страницу, сохраняя уже загруженные строки при временной ошибке.
export function useHistory(page: number) {
  const [state, setState] = useState<HistoryState | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let loading = false;
    let active = false;
    const load = async () => {
      if (stopped || loading) return;
      loading = true;
      window.clearTimeout(timer);
      try {
        const data = await getHistoryPage(PAGE_SIZE, (page - 1) * PAGE_SIZE);
        if (stopped) return;
        active = data.items.some(
          (item) => item.run_state === 'queued' || item.run_state === 'running',
        );
        setState({ page, data, error: null });
      } catch (error) {
        if (stopped) return;
        active = isTemporaryApiError(error);
        setState((previous) => ({
          page,
          data: active && previous?.page === page ? previous.data : null,
          error: describeApiError(error, 'Не удалось загрузить историю'),
        }));
      } finally {
        loading = false;
        if (!stopped && active && !document.hidden) timer = window.setTimeout(load, 10000);
      }
    };
    const onVisibility = () => {
      if (document.hidden) window.clearTimeout(timer);
      else void load();
    };
    void load();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onVisibility);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onVisibility);
    };
  }, [page, revision]);

  const current = state?.page === page ? state : null;
  function retry() {
    setState(null);
    setRevision((count) => count + 1);
  }
  return { data: current?.data ?? null, error: current?.error ?? null, retry };
}
