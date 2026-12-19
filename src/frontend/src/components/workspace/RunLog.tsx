import React from 'react';
import { makeStyles, tokens } from '@fluentui/react-components';
import { appTokens } from '@/theme/themes';
import { RunStatus } from '@/types';
import type { RunLogsView } from '@/hooks/useRunLogs';
import { RunDiagnosticLogs } from './RunDiagnosticLogs';
import { getStepStates, resultLabels, stageLabels, steps } from './runProgress';

// info — всё идёт хорошо, status — ожидание или предупреждение, error — ошибка
type LineKind = 'info' | 'status' | 'error' | 'muted';

interface LogLine {
  kind: LineKind;
  text: string;
}

const prefixes: Record<LineKind, string> = {
  info: '[INFO]',
  status: '[STATUS]',
  error: '[STATUS]',
  muted: '',
};

// Строки терминала по текущему статусу проверки
function buildLines(
  run: RunStatus | null,
  submitMessage: string | null,
  submitError: string | null,
  isConnectionLost: boolean,
  runError: string | null,
  emptyHint: string,
): LogLine[] {
  const lines: LogLine[] = [];

  if (submitError) lines.push({ kind: 'error', text: submitError });
  if (!submitMessage && !run && !runError && !isConnectionLost) {
    if (!submitError) lines.push({ kind: 'muted', text: emptyHint });
    return lines;
  }
  if (submitMessage) lines.push({ kind: 'info', text: submitMessage });
  if (runError) {
    lines.push({ kind: 'error', text: runError });
    return lines;
  }

  if (!run) {
    lines.push({ kind: 'status', text: 'Узнаём статус проверки...' });
  } else if (run.state === 'not_started') {
    lines.push({ kind: 'status', text: 'Проверка этого решения не запускалась' });
  } else if (run.state === 'queued') {
    lines.push({
      kind: 'status',
      text:
        run.queue_position === null
          ? 'В очереди на проверку'
          : 'Место в очереди — ' + run.queue_position,
    });
  } else {
    if (run.mode === 'mock') {
      lines.push({ kind: 'status', text: 'Демонстрационная проверка без платы, не засчитывается' });
    } else {
      const states = getStepStates(run);
      steps.forEach((label, index) => {
        if (states[index] === 'done') lines.push({ kind: 'info', text: `${label}: успешно` });
      });
    }

    if (run.state === 'running' && run.stage) {
      const seconds = Math.round(run.elapsed_seconds);
      lines.push({ kind: 'status', text: `${stageLabels[run.stage]}... (${seconds} с)` });
    }

    if (run.state === 'finished') {
      const isPassed = run.result_status === 'passed';
      const title = run.result_status ? resultLabels[run.result_status] : 'Проверка завершена';
      lines.push({ kind: isPassed ? 'info' : 'error', text: title });
      if (run.error) lines.push({ kind: 'error', text: run.error.message });

      const summary = run.summary;
      if (summary && summary.executed > 0) {
        // Скрытые тесты учтены в итогах, но их входы и выходы студенту не показываем
        const hidden = summary.executed - run.tests.length;
        lines.push({
          kind: summary.failed > 0 ? 'error' : 'info',
          text: `Пройдено ${summary.passed} из ${summary.planned} тестов${hidden > 0 ? ` (скрытых: ${hidden})` : ''}`,
        });
      }
      for (const test of run.tests) {
        lines.push({
          kind: test.match ? 'info' : 'error',
          text: `Тест ${test.vector_index + 1}: din = ${test.din}, получено ${test.dout}, ожидалось ${test.expected_dout}`,
        });
      }
      if (run.mode === 'hardware' && run.hardware_verified) {
        lines.push({ kind: 'info', text: 'Проверено на плате' });
      }
    }
  }

  if (isConnectionLost) {
    lines.push({ kind: 'status', text: 'Статус проверки временно недоступен, пробуем снова...' });
  }
  return lines;
}

const useStyles = makeStyles({
  terminal: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    overflowWrap: 'anywhere',
    scrollbarWidth: 'thin',
    scrollbarColor: `${tokens.colorNeutralForeground3} transparent`,
    padding: '16px 20px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: appTokens.terminalBackground,
    fontSize: '14px',
    lineHeight: '1.8',
  },
  // Заголовок «Терминал» и действие справа (например, ссылка на отчёт)
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '16px',
    marginBottom: '12px',
    flexWrap: 'wrap',
  },
  title: {
    margin: 0,
    fontSize: '14px',
    fontWeight: '600',
    color: appTokens.terminalTitle,
  },
  lines: {
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  info: { color: appTokens.terminalInfo },
  status: { color: appTokens.terminalStatus },
  error: { color: appTokens.terminalError },
  muted: { color: appTokens.terminalTitle },
});

interface RunLogProps {
  run: RunStatus | null;
  emptyHint: string;
  isSubmitting: boolean;
  submitMessage: string | null;
  submitError: string | null;
  isConnectionLost: boolean;
  runError: string | null;
  logsState: RunLogsView;
  action?: React.ReactNode; // что показать справа от заголовка
}

// «Терминал»: что происходит с отправленным решением, строка за строкой
export const RunLog: React.FC<RunLogProps> = ({
  run,
  emptyHint,
  isSubmitting,
  submitMessage,
  submitError,
  isConnectionLost,
  runError,
  logsState,
  action,
}) => {
  const styles = useStyles();
  const lines: LogLine[] = isSubmitting
    ? [{ kind: 'info', text: 'Отправляем решение…' }]
    : buildLines(run, submitMessage, submitError, isConnectionLost, runError, emptyHint);

  return (
    <div className={styles.terminal}>
      <div className={styles.header}>
        <h2 className={styles.title}>Терминал</h2>
        {action}
      </div>
      {/* aria-live: скринридер зачитает новые строки, когда статус изменится */}
      <ul className={styles.lines} aria-live="polite">
        {lines.map((line, index) => (
          <li key={index} className={styles[line.kind]}>
            {prefixes[line.kind] && `${prefixes[line.kind]} `}
            {line.text}
          </li>
        ))}
      </ul>
      {!isSubmitting && run?.run_id && (
        <ul className={styles.lines} aria-label="Журналы проверки">
          <RunDiagnosticLogs run={run} logsState={logsState} />
        </ul>
      )}
    </div>
  );
};
