import { useEffect, useState } from 'react';
import { describeApiError } from '@/api/errorMessages';
import { getLatestSubmission } from '@/api/submissions';
import { SubmissionDetail } from '@/types';

interface LatestState {
  labId: string | undefined;
  submission: SubmissionDetail | null;
  isLoaded: boolean;
  error: string | null;
}
function emptyState(labId: string | undefined): LatestState {
  return { labId, submission: null, isLoaded: false, error: null };
}

// Пустая история и ошибка её загрузки — разные состояния.
export function useLatestSubmission(labId: string | undefined) {
  const [state, setState] = useState<LatestState>(() => emptyState(labId));
  const [reloadCount, setReloadCount] = useState(0);
  useEffect(() => {
    if (!labId) return;
    let ignore = false;
    getLatestSubmission(labId)
      .then((submission) => {
        if (!ignore) setState({ ...emptyState(labId), submission, isLoaded: true });
      })
      .catch((error: unknown) => {
        if (!ignore)
          setState({
            ...emptyState(labId),
            error: describeApiError(error, 'Не удалось загрузить последнюю отправку'),
          });
      });
    return () => {
      ignore = true;
    };
  }, [labId, reloadCount]);
  const retry = () => {
    setState(emptyState(labId));
    setReloadCount((count) => count + 1);
  };
  const current = state.labId === labId ? state : emptyState(labId);
  return { ...current, retry };
}
