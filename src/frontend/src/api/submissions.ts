import {
  RunLogs,
  RunStatus,
  SubmissionDetail,
  SubmissionLanguage,
  SubmissionSummary,
} from '@/types';
import { ApiConnectionError, apiRequest } from './client';

// Отправить код решения. Сервер сохраняет его и ставит проверку в очередь
function validSubmission(item: SubmissionSummary) {
  return (
    typeof item?.id === 'string' &&
    !!item.id &&
    typeof item.lab_id === 'string' &&
    !!item.lab_id &&
    typeof item.created_at === 'string' &&
    Number.isFinite(Date.parse(item.created_at))
  );
}

export async function submitSolution(
  labId: string,
  sourceCode: string,
  language: SubmissionLanguage,
): Promise<SubmissionSummary> {
  const result = await apiRequest<SubmissionSummary>(
    `/labs/${encodeURIComponent(labId)}/submissions`,
    {
      method: 'POST',
      body: { source_code: sourceCode, language },
      withCsrf: true,
    },
  );
  if (!validSubmission(result) || result.lab_id !== labId)
    throw new ApiConnectionError('invalid-response');
  return result;
}

// Последняя попытка проверки отправленного решения. Только чтение, поэтому без CSRF
export async function getSubmissionRun(submissionId: string): Promise<RunStatus> {
  const run = await apiRequest<RunStatus>(`/submissions/${encodeURIComponent(submissionId)}/run`);
  if (
    run?.submission_id !== submissionId ||
    !['not_started', 'queued', 'running', 'finished'].includes(run.state) ||
    !(run.run_id === null || typeof run.run_id === 'string') ||
    !(
      run.stage === null ||
      [
        'dispatch',
        'validating',
        'locking',
        'building',
        'programming',
        'testing',
        'finalizing',
      ].includes(run.stage)
    ) ||
    ![null, 'hardware', 'mock'].includes(run.mode) ||
    typeof run.hardware_verified !== 'boolean' ||
    !Number.isFinite(run.elapsed_seconds) ||
    !(run.poll_after_seconds === null || Number.isFinite(run.poll_after_seconds)) ||
    !(
      run.result_status === null ||
      [
        'passed',
        'mismatch',
        'build_error',
        'board_error',
        'invalid_input',
        'busy',
        'internal_error',
        'window_closed',
      ].includes(run.result_status)
    ) ||
    !(
      run.error === null ||
      (typeof run.error?.message === 'string' && typeof run.error.code === 'string')
    ) ||
    !(
      run.summary === null ||
      [run.summary?.planned, run.summary?.executed, run.summary?.passed, run.summary?.failed].every(
        Number.isInteger,
      )
    ) ||
    !Array.isArray(run.tests) ||
    !run.tests.every(
      (test) =>
        Number.isInteger(test?.vector_index) &&
        typeof test.match === 'boolean' &&
        Number.isInteger(test.steps) &&
        typeof test.din === 'string' &&
        /^0x[0-3][0-9a-f]{2}$/i.test(test.din) &&
        [test.dout, test.expected_dout, test.mask].every(
          (word) => typeof word === 'string' && /^0x[0-3][0-9a-f]{4}$/i.test(word),
        ),
    )
  )
    throw new ApiConnectionError('invalid-response');
  return run;
}

// Сервер отдаёт публичные текстовые журналы, null — журнал ещё не появился
// или не сохранился для старой проверки.
export async function getSubmissionLogs(submissionId: string): Promise<RunLogs> {
  const logs = await apiRequest<RunLogs>(`/submissions/${encodeURIComponent(submissionId)}/logs`);
  if (
    !logs ||
    !(logs.run_id === null || typeof logs.run_id === 'string') ||
    !(logs.build === null || typeof logs.build === 'string') ||
    !(logs.program === null || typeof logs.program === 'string') ||
    !(
      logs.error === null ||
      (typeof logs.error?.code === 'string' && typeof logs.error.message === 'string')
    )
  ) {
    throw new ApiConnectionError('invalid-response');
  }
  return logs;
}

// Одно отправленное решение вместе с кодом: для отчёта о проверке
export async function getSubmission(submissionId: string): Promise<SubmissionDetail> {
  const detail = await apiRequest<SubmissionDetail>(
    `/submissions/${encodeURIComponent(submissionId)}`,
  );
  if (
    !validSubmission(detail) ||
    detail.id !== submissionId ||
    typeof detail.source_code !== 'string' ||
    !['verilog', 'systemverilog'].includes(detail.language)
  )
    throw new ApiConnectionError('invalid-response');
  return detail;
}

// Отправки по лабораторной, от новых к старым. Сервер отдаёт не больше 100 за раз
export async function getLabSubmissions(labId: string, limit = 20): Promise<SubmissionSummary[]> {
  const list = await apiRequest<SubmissionSummary[]>(
    `/labs/${encodeURIComponent(labId)}/submissions?limit=${limit}`,
  );
  if (!Array.isArray(list) || !list.every((item) => validSubmission(item) && item.lab_id === labId))
    throw new ApiConnectionError('invalid-response');
  return list;
}

// Последнее отправленное решение по лабораторной вместе с кодом. null — ещё не отправляли
export async function getLatestSubmission(labId: string): Promise<SubmissionDetail | null> {
  // Сервер отдаёт список от новых к старым, поэтому достаточно первой записи
  const list = await getLabSubmissions(labId, 1);
  if (list.length === 0) return null;
  return getSubmission(list[0].id);
}
