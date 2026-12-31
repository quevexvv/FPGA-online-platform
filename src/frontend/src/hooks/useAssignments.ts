import { useState, useEffect } from 'react';
import { getMyAssignments } from '@/api/labs';
import { describeApiError } from '@/api/errorMessages';

// Ошибка назначений не должна скрывать весь каталог.
export function useAssignments(enabled: boolean) {
  const [ids, setIds] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getMyAssignments()
      .then((items) => {
        if (active) setIds(new Set(items.map((item) => item.lab_id)));
      })
      .catch((err) => {
        if (active) setError(describeApiError(err, 'Не удалось загрузить назначения'));
      });
    return () => {
      active = false;
    };
  }, [enabled, revision]);
  return {
    ids: enabled ? ids : null,
    error: enabled ? error : null,
    retry() {
      setError(null);
      setRevision((v) => v + 1);
    },
  };
}
