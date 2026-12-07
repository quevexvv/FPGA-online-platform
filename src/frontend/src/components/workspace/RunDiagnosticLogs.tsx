import React from 'react';
import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { appTokens } from '@/theme/themes';
import type { RunLogsView } from '@/hooks/useRunLogs';
import type { RunStatus } from '@/types';

const useStyles = makeStyles({
  heading: {
    margin: '12px 0 4px',
    fontSize: '13px',
    fontWeight: '600',
    color: appTokens.terminalTitle,
  },
  log: {
    margin: '0 0 8px',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: '13px',
    lineHeight: '1.6',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    color: tokens.colorNeutralForeground1,
  },
  muted: {
    color: appTokens.terminalTitle,
    fontSize: '13px',
  },
  notice: {
    color: appTokens.terminalStatus,
    marginTop: '8px',
    fontSize: '13px',
  },
  error: { color: appTokens.terminalError },
});

interface RunDiagnosticLogsProps {
  run: RunStatus | null;
  logsState: RunLogsView;
}

// Общие строки для терминала рабочего пространства и консоли отчёта.
export const RunDiagnosticLogs: React.FC<RunDiagnosticLogsProps> = ({ run, logsState }) => {
  const styles = useStyles();
  if (!run?.run_id) return null;

  const { logs, isLoading, error, isRetrying, retry } = logsState;
  const missing = error
    ? 'Журнал недоступен'
    : isLoading
      ? 'Загружаем журнал...'
      : run.state === 'finished'
        ? 'Журнал не сохранён или этап не запускался'
        : 'Журнал пока не получен';

  const sections = [
    { label: 'Лог сборки', text: logs?.build },
    { label: 'Лог прошивки', text: logs?.program },
  ];

  return (
    <>
      {sections.map(({ label, text }) => (
        <li key={label}>
          <h3 className={styles.heading}>{label}</h3>
          {text ? (
            <pre className={styles.log}>{text}</pre>
          ) : (
            <span className={styles.muted}>{text === '' ? 'Журнал пуст' : missing}</span>
          )}
        </li>
      ))}
      {/* Та же ошибка приходит в /run. Не выводим её повторно. */}
      {logs?.error && !run.error && <li className={styles.error}>{logs.error.message}</li>}
      {error && (
        <li className={styles.notice} role="status">
          Не удалось обновить журналы: {error}.{logs && ' Показаны последние полученные данные.'}
          {isRetrying ? (
            ' Повторяем запрос...'
          ) : (
            <Button size="small" appearance="subtle" onClick={retry}>
              Повторить
            </Button>
          )}
        </li>
      )}
    </>
  );
};
