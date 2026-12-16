import { apiRequest, ApiConnectionError } from './client';

export interface RunSample {
  run_id: string;
  seq: number;
  vector_index: number;
  step: number;
  din: string;
  dout: string;
  elapsed_us: number | null;
}

interface SamplePage {
  run_id: string;
  items: RunSample[];
  next_after: number;
  has_more: boolean;
  finished: boolean;
  complete: boolean;
  incomplete: boolean;
}

const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

// Снимки преподаватель получает в контексте группы. Владелец (в том числе автор пробы)
// пользуется обычным маршрутом отправки.
export async function getRunSamples(
  submissionId: string,
  runId: string,
  after: number,
  groupId: string | undefined,
  signal: AbortSignal,
) {
  const scope = groupId === undefined ? '' : '/teacher/groups/' + encodeURIComponent(groupId);
  const query = new URLSearchParams({ run_id: runId, after: String(after), limit: '200' });
  const data = await apiRequest<SamplePage>(
    scope + '/submissions/' + encodeURIComponent(submissionId) + '/run/samples?' + query,
    { signal, timeoutMs: 5000 },
  );

  const invalid = () => new ApiConnectionError('invalid-response');
  if (
    data?.run_id !== runId ||
    !Array.isArray(data.items) ||
    data.items.length > 200 ||
    ![data.finished, data.complete, data.incomplete, data.has_more].every(
      (v) => typeof v === 'boolean',
    ) ||
    (data.complete && data.incomplete) ||
    (!data.finished && (data.complete || data.incomplete)) ||
    (data.has_more && !data.items.length)
  )
    throw invalid();

  let last = after;
  for (const s of data.items) {
    if (
      s?.run_id !== runId ||
      !count(s.seq) ||
      s.seq <= last ||
      (!data.finished && s.seq !== last + 1) ||
      !count(s.vector_index) ||
      !count(s.step) ||
      !(s.elapsed_us === null || count(s.elapsed_us)) ||
      typeof s.din !== 'string' ||
      !/^0x[0-3][0-9a-f]{2}$/i.test(s.din) ||
      typeof s.dout !== 'string' ||
      !/^0x[0-3][0-9a-f]{4}$/i.test(s.dout)
    )
      throw invalid();
    last = s.seq;
  }
  if (data.next_after !== last) throw invalid();
  return data;
}
