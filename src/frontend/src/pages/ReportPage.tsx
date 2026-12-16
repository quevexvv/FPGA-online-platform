import type { SubmissionDetail, RunStatus } from '@/types';
import type { RunLogsView } from '@/hooks/useRunLogs';
import React, { useState } from 'react';
import {
  Button,
  makeStyles,
  mergeClasses,
  MessageBar,
  MessageBarBody,
  Spinner,
  Tab,
  TabList,
  tokens,
} from '@fluentui/react-components';
import { Link, useLocation, useParams } from 'react-router';
import { useTestPlayback } from '@/hooks/useTestPlayback';
import { useRunStatus } from '@/hooks/useRunStatus';
import { useRunLogs } from '@/hooks/useRunLogs';
import { useSubmission } from '@/hooks/useSubmission';
import { SourceDownload } from '@/components/report/SourceDownload';
import { CodeEditor } from '@/components/workspace/CodeEditor';
import { OpenTestsTable } from '@/components/report/OpenTestsTable';
import { ReportBoard } from '@/components/report/ReportBoard';
import { ReportConsole } from '@/components/report/ReportConsole';
import { ReportSummary } from '@/components/report/ReportSummary';

const useStyles = makeStyles({
  page: {
    height: '100%',
    boxSizing: 'border-box',
    padding: '16px',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  topRow: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '16px',
    fontSize: '13px',
    color: tokens.colorNeutralForeground2,
  },
  // Хлебные крошки: «История / Лабораторная: файл»
  breadcrumbs: {
    display: 'flex',
    flexWrap: 'wrap',
    overflowWrap: 'anywhere',
    gap: '8px',
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  crumbSeparator: {
    '::before': { content: '"/"', marginRight: '8px' },
  },
  link: {
    color: tokens.colorBrandForeground1,
    textDecoration: 'none',
    ':hover': { textDecoration: 'underline' },
  },
  card: {
    boxSizing: 'border-box',
    padding: '24px 28px',
    '@media (max-width: 820px)': { padding: '16px' },
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
  // Слева таблица и консоль, справа плата на всю высоту
  grid: {
    display: 'grid',
    gridTemplateColumns: 'minmax(680px, 1fr) minmax(0, 1fr)',
    gridTemplateAreas: '"tests board" "console board"',
    gap: '24px',
    '@media (max-width: 1180px)': {
      gridTemplateColumns: 'minmax(0, 1fr)',
      gridTemplateAreas: '"tests" "board" "console"',
    },
  },
  tests: { gridArea: 'tests' },
  board: { gridArea: 'board' },
  console: { gridArea: 'console' },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: '8px 16px',
    marginBottom: '16px',
  },
  cardTitle: {
    margin: 0,
    fontSize: '16px',
    fontWeight: '700',
    color: tokens.colorNeutralForeground1,
  },
  hint: {
    fontSize: '12px',
    color: tokens.colorNeutralForeground2,
  },
  empty: {
    margin: 0,
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
  },
  codeCard: {
    flexShrink: 0,
    height: '560px',
    padding: 0,
    overflow: 'hidden',
  },
  stateMessage: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '12px',
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
    backgroundColor: tokens.colorNeutralBackground2,
  },
});

type ReportTab = 'report' | 'code';

// Дата и время отправки: «23.10.2026, 14:10»
function formatDateTime(isoDate: string): string {
  return new Date(isoDate).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Полный отчёт о проверке одной отправки: /history/:submissionId
export const ReportPage: React.FC<{ teacher?: boolean }> = ({ teacher }) => {
  const styles = useStyles();
  const { submissionId } = useParams();
  const { state } = useLocation();
  const page = state?.page;
  const base = teacher ? '/teacher/history' : '/history';
  const historyUrl = base + (Number.isSafeInteger(page) && page > 1 ? '?page=' + page : '');
  const { submission, lab, error, isNotFound, retry } = useSubmission(submissionId, !teacher);
  // Тот же хук, что в рабочем пространстве: если проверка ещё идёт, отчёт обновится сам
  const { run, isConnectionLost, error: runError } = useRunStatus(submissionId ?? null);
  const logsState = useRunLogs(run);
  if (isNotFound) {
    return (
      <div className={styles.stateMessage}>
        Отчёт не найден
        <Link to={historyUrl} className={styles.link}>
          К истории проверок
        </Link>
      </div>
    );
  }
  if (error) {
    return (
      <div className={styles.stateMessage} role="alert">
        {error}
        <Button onClick={retry}>Повторить</Button>
      </div>
    );
  }
  if (!submission) {
    return (
      <div className={styles.stateMessage}>
        <Spinner label="Загружаем отчёт..." />
      </div>
    );
  }

  return (
    <ReportView
      submission={submission}
      run={run}
      logsState={logsState}
      isConnectionLost={isConnectionLost}
      runError={runError}
      historyUrl={historyUrl}
      historyLabel="История"
      labTitle={typeof state?.title === 'string' ? state.title : lab?.title}
      time={formatDateTime(submission.created_at)}
      codeHeader={<SourceDownload submission={submission} />}
    />
  );
};

interface ReportViewProps {
  submission: Pick<SubmissionDetail, 'language' | 'source_code'>;
  run: RunStatus | null;
  logsState: RunLogsView;
  isConnectionLost: boolean;
  runError: string | null;
  historyUrl: string;
  historyLabel: string;
  groupId?: string;
  labTitle?: string;
  time?: string;
  codeHeader?: React.ReactNode;
}

// Каждый кабинет передаёт исходник и журналы из своего API.
export function ReportView({
  submission,
  run,
  logsState,
  isConnectionLost,
  runError,
  historyUrl,
  historyLabel,
  groupId,
  labTitle,
  time,
  codeHeader,
}: ReportViewProps) {
  const styles = useStyles();
  const [tab, setTab] = useState<ReportTab>('report');
  const view = useTestPlayback(run, groupId);
  const { tests, frame, playback } = view;

  return (
    <div className={styles.page}>
      <div className={styles.topRow}>
        <nav aria-label="Навигация">
          <ol className={styles.breadcrumbs}>
            <li>
              <Link to={historyUrl} className={styles.link}>
                {historyLabel}
              </Link>
            </li>
            <li className={styles.crumbSeparator} aria-current="page">
              {labTitle ? `${labTitle}: ` : ''}student_top.
              {submission.language === 'systemverilog' ? 'sv' : 'v'}
            </li>
          </ol>
        </nav>
        {time && <span>{time}</span>}
      </div>

      {isConnectionLost && (
        <MessageBar intent="warning">
          <MessageBarBody>
            Статус проверки временно недоступен. Повторяем запрос автоматически.
            {run ? ' Показаны последние полученные данные.' : ''}
          </MessageBarBody>
        </MessageBar>
      )}
      {runError && (
        <MessageBar intent="error">
          <MessageBarBody>
            {runError}.{run ? ' Показаны последние полученные данные.' : ''}
          </MessageBarBody>
        </MessageBar>
      )}
      {(run || (!isConnectionLost && !runError)) && <ReportSummary run={run} />}

      <TabList
        selectedValue={tab}
        onTabSelect={(_, data) => {
          playback.pause();
          setTab(data.value as ReportTab);
        }}
      >
        <Tab value="report">Отчёт</Tab>
        <Tab value="code">Код попытки</Tab>
      </TabList>

      {tab === 'report' && (
        <div className={styles.grid}>
          <section
            className={mergeClasses(styles.card, styles.tests)}
            aria-labelledby="report-tests-title"
          >
            <div className={styles.cardHeader}>
              <h2 id="report-tests-title" className={styles.cardTitle}>
                Открытые примеры
              </h2>
              {tests.length > 0 && (
                <span className={styles.hint}>
                  Выберите строку, чтобы увидеть выход в конце теста
                </span>
              )}
            </div>
            {tests.length > 0 ? (
              <OpenTestsTable
                tests={tests}
                selectedIndex={frame?.row ?? -1}
                onSelect={view.selectTest}
              />
            ) : (
              <p className={styles.empty}>
                {run?.state === 'not_started'
                  ? 'Проверка не запускалась'
                  : run?.state === 'finished'
                    ? 'Для этой попытки нет открытых результатов'
                    : isConnectionLost || runError
                      ? 'Результаты проверки пока недоступны'
                      : 'Появятся, когда проверка закончится'}
              </p>
            )}
          </section>

          <ReportBoard
            key={run?.run_id}
            view={view}
            className={mergeClasses(styles.card, styles.board)}
            run={run}
          />
          <ReportConsole
            className={mergeClasses(styles.card, styles.console)}
            run={run}
            logsState={logsState}
            statusUnavailable={isConnectionLost || !!runError}
          />
        </div>
      )}

      {tab === 'code' && (
        <section className={mergeClasses(styles.card, styles.codeCard)} aria-label="Код попытки">
          {codeHeader}
          <CodeEditor
            initialValue={submission.source_code}
            ariaLabel="Код отправленного решения, только чтение"
            readOnly
          />
        </section>
      )}
    </div>
  );
}
