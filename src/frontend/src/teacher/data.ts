import { useCallback, useEffect, useState } from 'react';
import { ApiConnectionError, getApiSessionVersion } from '@/api/client';
import type { PageOptions } from '@/api/teacherCommon';
import { describeApiError } from '@/api/errorMessages';

// В API преподавателя часть списков не имеет total. Проверяем прогресс по id.
export async function collect<T>(
  read: (page: PageOptions) => Promise<T[]>,
  key: (row: T) => string,
) {
  const items = new Map<string, T>();
  const limit = 50;
  const session = getApiSessionVersion();
  for (let offset = 0; ; offset += limit) {
    const rows = await read({ offset, limit });
    if (session !== getApiSessionVersion()) throw new ApiConnectionError('invalid-response');
    const before = items.size;
    for (const row of rows) items.set(key(row), row);
    if (rows.length < limit) return [...items.values()];
    if (before === items.size) throw new ApiConnectionError('invalid-response');
  }
}

export function useLoad<T>(query: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    query: typeof query;
    attempt: number;
    data: T | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    let active = true;
    const session = getApiSessionVersion();
    const current = () => active && getApiSessionVersion() === session;
    query().then(
      (data) => {
        if (current()) setResult({ query, attempt, data, error: null });
      },
      (reason) => {
        if (current())
          setResult({
            query,
            attempt,
            data: null,
            error: describeApiError(reason, 'Не удалось загрузить данные'),
          });
      },
    );
    return () => {
      active = false;
    };
  }, [query, attempt]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const visible = result && result.query === query && result.attempt === attempt ? result : null;
  return { data: visible?.data ?? null, error: visible?.error ?? null, retry };
}
