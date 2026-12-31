import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { getStudentReport, getStudentLogs, type StudentReport } from '@/api/teacherGroups';
import { describeApiError, isTemporaryApiError } from '@/api/errorMessages';
import { getApiSessionVersion } from '@/api/client';
import { useRunLogs } from '@/hooks/useRunLogs';
import { ReportView } from '@/pages/ReportPage';
import { useTeacherStyles } from './styles';
import { Back, LoadState } from './Shared';
import { tomsk } from './time';

function useTeacherReport(groupId: string, id: string) {
  const [report, setReport] = useState<StudentReport | null>(null);
  const [lost, setLost] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const version = getApiSessionVersion();
    const active = () => !stopped && version === getApiSessionVersion();
    async function load() {
      if (!active()) return;
      try {
        const next = await getStudentReport(groupId, id);
        if (!active()) return;
        setReport(next);
        setLost(false);
        setError(null);
        if (next.run.state === 'running' || next.run.state === 'queued')
          timer = window.setTimeout(load, Math.max(1, next.run.poll_after_seconds ?? 3) * 1000);
      } catch (e) {
        if (!active()) return;
        if (isTemporaryApiError(e)) {
          setLost(true);
          timer = window.setTimeout(load, 5000);
        } else {
          // Доступ к группе мог быть отозван во время проверки.
          setReport(null);
          setLost(false);
        }
        setError(describeApiError(e, 'Не удалось получить отчёт'));
      }
    }
    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [groupId, id, revision]);
  return {
    report,
    lost,
    error,
    retry: () => {
      setError(null);
      setRevision((n) => n + 1);
    },
  };
}

export default function StudentReportPage() {
  const { groupId = '', submissionId = '' } = useParams();
  const { state } = useLocation();
  const s = useTeacherStyles();
  const { report, lost, error, retry } = useTeacherReport(groupId, submissionId);
  const readLogs = useCallback((id: string) => getStudentLogs(groupId, id), [groupId]);
  const logs = useRunLogs(report?.run ?? null, readLogs);
  const fromStudent =
    typeof state?.studentId === 'string' && /^[0-9a-f-]{36}$/i.test(state.studentId);
  const search =
    typeof state?.search === 'string' && state.search.startsWith('?') ? state.search : '';
  const url =
    '/teacher/groups/' + groupId + (fromStudent ? '/students/' + state.studentId + search : '');
  const back = fromStudent ? 'К успеваемости' : 'К группе';
  if (!report)
    return (
      <div className={s.page}>
        <section className={s.card}>
          <Back to={url}>{back}</Back>
          <LoadState error={error} retry={retry} />
          {lost && <p className={s.muted}>Повторяем запрос автоматически.</p>}
        </section>
      </div>
    );
  return (
    <ReportView
      key={report.run.run_id}
      groupId={groupId}
      submission={report}
      run={report.run}
      logsState={logs}
      isConnectionLost={lost}
      runError={null}
      historyUrl={url}
      historyLabel={back}
      labTitle={typeof state?.title === 'string' ? state.title : undefined}
      time={
        typeof state?.time === 'string' && Number.isFinite(Date.parse(state.time))
          ? tomsk(state.time) + ' (Томск)'
          : undefined
      }
    />
  );
}
