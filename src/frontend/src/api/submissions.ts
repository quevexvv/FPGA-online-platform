import {
  RunLogs,
  RunStatus,
  SubmissionDetail,
  SubmissionLanguage,
  SubmissionSummary,
} from '@/types';
import { ApiConnectionError, apiRequest } from './client';

// Отправить код решения. Сервер сохраняет его и ставит проверку в очередь
export function submitSolution(
  labId: string,
  sourceCode: string,
  language: SubmissionLanguage,
): Promise<SubmissionSummary> {
  return apiRequest<SubmissionSummary>(`/labs/${encodeURIComponent(labId)}/submissions`, {
    method: 'POST',
    body: { source_code: sourceCode, language },
    withCsrf: true,
  });
}

// Последняя попытка проверки отправленного решения. Только чтение, поэтому без CSRF
export function getSubmissionRun(submissionId: string): Promise<RunStatus> {
  return apiRequest<RunStatus>(`/submissions/${encodeURIComponent(submissionId)}/run`);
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
export function getSubmission(submissionId: string): Promise<SubmissionDetail> {
  return apiRequest<SubmissionDetail>(`/submissions/${encodeURIComponent(submissionId)}`);
}

// Отправки по лабораторной, от новых к старым. Сервер отдаёт не больше 100 за раз
export function getLabSubmissions(labId: string, limit = 20): Promise<SubmissionSummary[]> {
  return apiRequest<SubmissionSummary[]>(
    `/labs/${encodeURIComponent(labId)}/submissions?limit=${limit}`,
  );
}

// Последнее отправленное решение по лабораторной вместе с кодом. null — ещё не отправляли
export async function getLatestSubmission(labId: string): Promise<SubmissionDetail | null> {
  // Сервер отдаёт список от новых к старым, поэтому достаточно первой записи
  const list = await getLabSubmissions(labId, 1);
  if (list.length === 0) return null;
  return getSubmission(list[0].id);
}
