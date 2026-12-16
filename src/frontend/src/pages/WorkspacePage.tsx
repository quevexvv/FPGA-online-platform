import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  makeStyles,
  mergeClasses,
  Select,
  Spinner,
  Tab,
  TabList,
  tokens,
} from '@fluentui/react-components';
import { ArrowReset20Regular, Play20Filled } from '@fluentui/react-icons';
import { Link, Navigate, useParams } from 'react-router';
import { ApiConnectionError, ApiError } from '@/api/client';
import { describeApiError, isMutationOutcomeUnknown } from '@/api/errorMessages';
import { useAuth } from '@/auth/AuthContext';
import { sourceProblem } from '@/components/workspace/sourceValidation';
import { submitSolution, submitTrial } from '@/api/submissions';
import { useCodeDraft } from '@/hooks/useCodeDraft';
import { ExpectedBoard, OpenExamples } from '@/components/labs/OpenExamples';
import { useExamplePlayback } from '@/hooks/useExamplePlayback';
import { useLab } from '@/hooks/useLab';
import { labLockReason } from '@/components/labs/labLockReason';
import { useLatestSubmission } from '@/hooks/useLatestSubmission';
import { useRunStatus } from '@/hooks/useRunStatus';
import { useRunLogs } from '@/hooks/useRunLogs';
import { CodeEditor, type CodeEditorHandle } from '@/components/workspace/CodeEditor';
import { RunLog } from '@/components/workspace/RunLog';
import { RunSteps } from '@/components/workspace/RunSteps';
import { getStepStates } from '@/components/workspace/runProgress';
import { FpgaBoard } from '@/components/board/FpgaBoard';
import { PlaybackControls } from '@/components/board/PlaybackControls';
import { RunFrameInfo } from '@/components/board/RunFrameInfo';
import { useTestPlayback } from '@/hooks/useTestPlayback';
import { TestPicker } from '@/components/board/TestPicker';
import { boardStateFromTest, mismatchedLeds } from '@/components/board/boardLayout';
import { LabDetail, RunTest, SubmissionDetail } from '@/types';

const useStyles = makeStyles({
  // Две равные колонки: редактор, плата и проверка
  page: {
    height: '100%',
    boxSizing: 'border-box',
    padding: '16px',
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
    gridTemplateRows: 'minmax(0, 1fr)',
    gap: '16px',
    '@media (max-width: 700px)': {
      gridTemplateColumns: 'minmax(0, 1fr)',
      gridTemplateRows: 'max(360px, 55vh) auto',
      gap: '12px',
      padding: '12px',
      overflowY: 'auto',
    },
    backgroundColor: tokens.colorNeutralBackground2,
  },
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    boxSizing: 'border-box',
    // Без minHeight: 0 содержимое растянуло бы карточку выше экрана вместо прокрутки
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  rightColumn: {
    minHeight: 0,
    minWidth: 0,
    display: 'grid',
    gridTemplateRows: 'repeat(2, minmax(280px, 1fr))',
    gap: '16px',
    overflowY: 'auto',
    '@media (max-width: 700px)': {
      gridTemplateRows: 'minmax(300px, auto) minmax(320px, auto)',
      gap: '12px',
      overflowY: 'visible',
    },
  },
  boardCard: {
    padding: '8px',
    gap: '8px',
  },
  board: {
    flex: '1 1 0px',
    minHeight: 0,
    width: '100%',
    '@media (max-width: 700px)': { minHeight: '220px' },
  },
  // Кнопки тестов и подпись под платой, по центру, как и сама плата
  boardFooter: {
    maxHeight: '45%',
    overflowY: 'auto',
    flexShrink: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '4px 12px',
  },
  boardCaption: {
    margin: 0,
    fontSize: '13px',
    color: tokens.colorNeutralForeground2,
  },
  checkCard: {
    padding: '16px 20px',
    '@media (max-width: 820px)': { padding: '12px 8px' },
    gap: '8px',
  },
  // При недостатке места шкала переносится под кнопку
  checkHeader: {
    flexShrink: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '16px 32px',
  },
  lockNotice: {
    margin: 0,
    fontSize: '13px',
    color: tokens.colorNeutralForeground2,
    flexShrink: 0,
  },
  submitButton: {
    flexShrink: 0,
    minWidth: 'min(240px, 100%)',
  },
  steps: {
    flex: '1 1 340px',
    minWidth: 0,
    containerType: 'inline-size',
    overflowX: 'auto',
  },
  editorHeader: {
    flexShrink: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0 8px',
    padding: '4px 12px 0',
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  tabs: {
    '& [aria-selected="true"]': {
      backgroundColor: tokens.colorNeutralBackground2,
    },
  },
  resetButton: {
    flexShrink: 0,
    marginLeft: 'auto',
    marginBottom: '4px',
  },
  editorWrapper: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  hidden: {
    display: 'none',
  },
  reportLink: {
    fontSize: '14px',
    fontWeight: '600',
    color: tokens.colorBrandForeground1,
    textDecoration: 'none',
    ':hover': { textDecoration: 'underline' },
  },
  // Вкладка с заданием: условие и интерфейс прокручиваются, если не помещаются
  taskText: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    padding: '8px 24px 24px',
  },
  sectionTitle: {
    margin: '16px 0 8px',
    fontSize: '15px',
    fontWeight: '600',
    color: tokens.colorNeutralForeground1,
  },
  text: {
    margin: 0,
    fontSize: '14px',
    lineHeight: '1.6',
    color: tokens.colorNeutralForeground1,
    whiteSpace: 'pre-wrap',
  },
  // Сообщение на всю страницу: загрузка, ошибка, лабораторная не выбрана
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
  link: {
    color: tokens.colorBrandForeground1,
    fontWeight: '600',
    textDecoration: 'none',
  },
});

type EditorTab = 'code' | 'task';

// Последняя открытая лабораторная: вкладка «Рабочее пространство» в шапке открывает её.
// localStorage может быть недоступен (приватный режим, запрет в браузере), поэтому try/catch
const LAST_LAB_KEY = 'workspace:lastLabId';

function readLastLabId(userId: string): string | null {
  try {
    return localStorage.getItem(LAST_LAB_KEY + ':' + userId);
  } catch {
    return null;
  }
}

function saveLastLabId(userId: string, labId: string | null) {
  try {
    if (labId) localStorage.setItem(LAST_LAB_KEY + ':' + userId, labId);
    else localStorage.removeItem(LAST_LAB_KEY + ':' + userId);
  } catch {
    // Не получилось запомнить — не страшно, вкладка просто предложит выбрать лабораторную
  }
}

// Маркер возможной отправки переживает F5 и переход в историю в текущей вкладке.
function readUncertainSubmission(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === 'pending';
  } catch {
    return false;
  }
}
function saveUncertainSubmission(key: string, uncertain: boolean) {
  try {
    if (uncertain) sessionStorage.setItem(key, 'pending');
    else sessionStorage.removeItem(key);
  } catch {
    /* При недоступном хранилище предупреждение останется в состоянии страницы. */
  }
}

// Время от сервера в UTC показываем в часовом поясе пользователя
function formatTime(isoDate: string): string {
  return new Date(isoDate).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Подпись под кнопками тестов: что не совпало в выбранном тесте
function testCaption(test: RunTest): string {
  const mismatches = mismatchedLeds(boardStateFromTest(test));
  const result =
    mismatches.length > 0 ? `не совпали ${mismatches.join(', ')}` : 'проверяемые выходы совпали';
  return `din = ${test.din}, ${result}`;
}

export type WorkspaceLab = Pick<
  LabDetail,
  | 'id'
  | 'kind'
  | 'title'
  | 'statement'
  | 'template'
  | 'interface_description'
  | 'open_examples'
  | 'is_locked'
  | 'blocked_reason'
>;

interface WorkspaceContentProps {
  lab: WorkspaceLab;
  trial?: {
    versionId: string;
    available: boolean;
    onPending: (value: boolean) => void;
    refreshBooking: () => void;
  };
  userId: string;
  // Последнее отправленное решение, если оно есть: с него и продолжаем
  lastSubmission: SubmissionDetail | null;
}

// Рабочее пространство для уже загруженной лабораторной
export const WorkspaceContent: React.FC<WorkspaceContentProps> = ({
  lab,
  userId,
  lastSubmission,
  trial,
}) => {
  const styles = useStyles();
  const [tab, setTab] = useState<EditorTab>('code');
  const selection = useExamplePlayback(lab.kind, lab.open_examples);
  const scope = userId + ':' + lab.id + (trial ? ':trial:' + trial.versionId : '');
  const draftKey = 'workspace:draft:' + scope;
  const uncertainKey = 'workspace:uncertain:' + scope;
  const historyUrl = trial ? '/teacher/history' : '/history';

  const { user } = useAuth();
  const canSubmit = user?.role === (trial ? 'teacher' : 'student');
  const { draft, initialCode, conflict, warning, save, reload, clearSubmitted } = useCodeDraft(
    draftKey,
    {
      code: lastSubmission?.source_code ?? lab.template,
      language: lastSubmission?.language ?? 'verilog',
    },
  );
  const { code, language } = draft;
  const problem = useMemo(() => sourceProblem(code), [code]);
  const editorRef = useRef<CodeEditorHandle>(null);
  const template = lab.template.replace(/\r\n?/g, '\n');
  const isExample = code.replace(/\r\n?/g, '\n') === template;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(
    lastSubmission ? `Последняя отправка: ${formatTime(lastSubmission.created_at)}` : null,
  );
  const [submissionUncertain, setSubmissionUncertain] = useState(() =>
    readUncertainSubmission(uncertainKey),
  );
  const [submitError, setSubmitError] = useState<string | null>(() =>
    readUncertainSubmission(uncertainKey)
      ? 'Предыдущая отправка могла сохраниться. Перед повторной отправкой проверьте историю.'
      : null,
  );
  // Последняя отправка: за её проверкой и следим
  const lastTrialKey = 'workspace:trial:' + scope;
  const [submissionId, setSubmissionId] = useState<string | null>(() => {
    if (!trial) return lastSubmission?.id ?? null;
    try {
      return sessionStorage.getItem(lastTrialKey);
    } catch {
      return null;
    }
  });
  const runStatus = useRunStatus(submissionId);
  const run = runStatus.run;
  const logsState = useRunLogs(run);

  const finishedRunId = run?.state === 'finished' ? run.run_id : null;
  const view = useTestPlayback(run);
  const { tests, playback, frame, live } = view;

  const isTrial = !!trial;
  useEffect(() => {
    if (!isTrial) saveLastLabId(userId, lab.id);
  }, [userId, lab.id, isTrial]);

  const handleCodeChange = (value: string) => {
    save({ code: value });
  };

  const handleResetExample = () => {
    if (isSubmitting || isExample) return;
    if (!window.confirm('Заменить текущий код исходным примером лабораторной?')) return;
    editorRef.current?.replaceCode(template);
  };

  const handleSubmit = async () => {
    if (
      !canSubmit ||
      trial?.available === false ||
      conflict ||
      lab.is_locked ||
      isSubmitting ||
      problem
    )
      return;
    if (
      submissionUncertain &&
      !window.confirm(
        'Предыдущая отправка могла сохраниться. Проверьте историю. Повторить отправку всё равно?',
      )
    )
      return;
    // Сохраняем текущий код до сетевого запроса. При ошибке черновик не удаляем.
    if (!save({})) return;
    // Сохраняем предыдущую попытку до подтверждения нового идентификатора.
    trial?.onPending(true);
    // Если вкладку обновят до ответа, исход запроса тоже останется неопределённым.
    saveUncertainSubmission(uncertainKey, true);
    setSubmissionUncertain(false);
    setIsSubmitting(true);
    setSubmitMessage(null);
    setSubmitError(null);
    try {
      const submission = trial
        ? await submitTrial(lab.id, trial.versionId, code, language)
        : await submitSolution(lab.id, code, language);
      if (
        !submission ||
        typeof submission.id !== 'string' ||
        typeof submission.created_at !== 'string'
      ) {
        throw new ApiConnectionError('invalid-response');
      }
      saveUncertainSubmission(uncertainKey, false);
      if (trial) {
        // Черновик пробы хранится отдельно для каждой версии. Источник отчёта всегда сервер.
        try {
          sessionStorage.setItem(lastTrialKey, submission.id);
        } catch {
          /* История доступна и без кеша. */
        }
        trial.refreshBooking();
      } else clearSubmitted(draft);
      // Время от сервера в UTC, показываем в часовом поясе пользователя
      const time = new Date(submission.created_at).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSubmitMessage(`Решение отправлено в ${time}`);
      setSubmissionId(submission.id);
    } catch (err) {
      const catalogError =
        trial &&
        err instanceof ApiError &&
        err.status === 503 &&
        (err.message === 'Test catalog is not configured' ||
          err.message === 'Test catalog unavailable or inconsistent');
      const uncertain = !catalogError && isMutationOutcomeUnknown(err);
      saveUncertainSubmission(uncertainKey, uncertain);
      if (catalogError) {
        setSubmitError('Каталог тестов недоступен. Обратитесь к администратору стенда.');
      } else if (trial && err instanceof ApiError && err.status === 409) {
        trial.refreshBooking();
        setSubmitError(
          err.message === 'Active booking required'
            ? 'Нужна действующая бронь этой работы. Откройте раздел «Стенд».'
            : 'Версия лабораторной изменилась. Скопируйте код и заново откройте пробный запуск.',
        );
      } else if (
        trial &&
        err instanceof ApiError &&
        err.status === 422 &&
        err.message === 'At least one test vector is required'
      ) {
        setSubmitError('Добавьте и сохраните хотя бы один тест.');
      } else if (uncertain) {
        setSubmissionUncertain(true);
        setSubmitError(
          `${describeApiError(err, 'Не удалось получить ответ')}. Решение могло сохраниться. Перед повторной отправкой проверьте историю.`,
        );
      } else if (
        err instanceof ApiError &&
        err.status === 403 &&
        err.message === 'Only students can submit solutions'
      ) {
        setSubmitError('Отправлять решения могут только студенты');
      } else if (err instanceof ApiError && err.status === 422) {
        setSubmitError('Код не принят: проверьте, что он не пустой и не превышает 64 КБ');
      } else if (err instanceof ApiError && err.status === 409) {
        if (err.message === 'Active booking required') {
          setSubmitError(
            'Для отправки решения нужна действующая бронь этой лабораторной. Откройте раздел «Бронь».',
          );
        } else if (err.message === 'deadline' || err.message === 'previous_lab') {
          setSubmitError(`${labLockReason(err.message)}. Заново откройте задание.`);
        } else {
          setSubmitError(
            'Данные изменились. Проверьте историю и заново откройте задание перед повторной отправкой',
          );
        }
      } else {
        setSubmitError(describeApiError(err, 'Не удалось отправить решение. Попробуйте ещё раз'));
      }
    } finally {
      trial?.onPending(false);
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      {/* Левая колонка: код и задание во вкладках */}
      <section className={styles.card} aria-label="Редактор кода">
        <div className={styles.editorHeader}>
          <TabList
            className={styles.tabs}
            selectedValue={tab}
            onTabSelect={(_, data) => {
              selection.playback.pause();
              playback.pause();
              setTab(data.value as EditorTab);
            }}
          >
            <Tab value="code">student_top.{language === 'systemverilog' ? 'sv' : 'v'}</Tab>
            <Tab value="task">Задание</Tab>
          </TabList>
          {tab === 'code' && (
            <Select
              size="small"
              aria-label="Язык решения"
              value={language}
              disabled={isSubmitting}
              onChange={(_, data) =>
                save({ language: data.value === 'systemverilog' ? 'systemverilog' : 'verilog' })
              }
            >
              <option value="verilog">Verilog</option>
              <option value="systemverilog">SystemVerilog</option>
            </Select>
          )}
          {tab === 'code' && (
            <Button
              className={styles.resetButton}
              appearance="subtle"
              icon={<ArrowReset20Regular />}
              iconPosition="after"
              disabled={isExample || isSubmitting}
              onClick={handleResetExample}
            >
              Обновить пример
            </Button>
          )}
        </div>

        {warning && (
          <p role="status" className={styles.lockNotice}>
            Хранилище браузера ограничено. Скопируйте код перед выходом.
          </p>
        )}
        {conflict && (
          <div role="alert" className={styles.lockNotice}>
            Черновик изменён в другой вкладке. Какую версию оставить?
            <div>
              <Button disabled={isSubmitting} onClick={() => save({}, true)}>
                Оставить мою
              </Button>
              <Button disabled={isSubmitting} onClick={reload}>
                Загрузить сохранённую
              </Button>
            </div>
          </div>
        )}
        {/* Редактор только прячем, а не убираем: так не теряются курсор и история отмены */}
        <div className={tab === 'code' ? styles.editorWrapper : styles.hidden}>
          <CodeEditor
            ref={editorRef}
            initialValue={initialCode}
            onChange={handleCodeChange}
            ariaLabel="Код решения"
          />
        </div>

        {tab === 'task' && (
          <div className={styles.taskText}>
            <h2 className={styles.sectionTitle}>{lab.title}</h2>
            <p className={styles.text}>{lab.statement}</p>
            <h2 className={styles.sectionTitle}>Интерфейс модуля</h2>
            <p className={styles.text}>{lab.interface_description}</p>
            <OpenExamples {...selection} />
          </div>
        )}
      </section>

      {/* Правая колонка: плата и проверка */}
      <div className={styles.rightColumn}>
        <section className={mergeClasses(styles.card, styles.boardCard)} aria-label="Плата">
          {tab === 'task' && lab.open_examples.length > 0 ? (
            <ExpectedBoard className={styles.board} {...selection} />
          ) : (
            <FpgaBoard
              className={styles.board}
              state={tab === 'code' && frame ? frame.state : null}
            />
          )}
          {tab === 'task' && !lab.open_examples.length && (
            <div className={styles.boardFooter}>
              <p className={styles.boardCaption}>У задания нет открытых примеров</p>
            </div>
          )}
          {tab === 'code' && (frame || view.error || view.missing) && (
            <div className={styles.boardFooter}>
              {run?.mode === 'mock' && <span className={styles.boardCaption}>Без платы</span>}
              {!live && tests.length > 0 && (
                <TestPicker
                  tests={tests}
                  selectedIndex={frame?.row ?? -1}
                  onSelect={view.selectTest}
                />
              )}
              {!live && <PlaybackControls playback={playback} />}
              <RunFrameInfo view={view} />
              {!live && frame?.test && (
                <p className={styles.boardCaption} aria-live="polite">
                  {testCaption(frame.test)}
                </p>
              )}
            </div>
          )}
        </section>

        <section
          className={mergeClasses(styles.card, styles.checkCard)}
          aria-label="Проверка решения"
        >
          <div className={styles.checkHeader}>
            {canSubmit ? (
              <Button
                className={styles.submitButton}
                appearance="primary"
                size="large"
                icon={<Play20Filled />}
                onClick={handleSubmit}
                disabled={
                  trial?.available === false ||
                  conflict ||
                  lab.is_locked ||
                  isSubmitting ||
                  !!problem
                }
              >
                {isSubmitting
                  ? 'Отправляем...'
                  : submissionUncertain
                    ? 'Повторить отправку'
                    : trial
                      ? 'Запустить пробу'
                      : 'Отправить на проверку'}
              </Button>
            ) : (
              <span>Отправка решений доступна только студентам</span>
            )}
            <div className={styles.steps}>
              {run?.mode === 'mock' ? (
                <p className={styles.boardCaption}>
                  Демонстрационная проверка без подключения платы
                </p>
              ) : (
                <RunSteps states={getStepStates(run)} />
              )}
            </div>
          </div>

          {problem && code.length > 0 && (
            <p className={styles.lockNotice} role="status">
              {problem}
            </p>
          )}
          {lab.is_locked && (
            <p className={styles.lockNotice}>
              Отправка недоступна. {labLockReason(lab.blocked_reason)}.
            </p>
          )}

          <RunLog
            run={run}
            submitMessage={submitError && run ? 'Ниже — данные предыдущей попытки.' : submitMessage}
            isSubmitting={isSubmitting}
            emptyHint={
              !canSubmit
                ? 'Просмотр лабораторной работы'
                : lab.is_locked
                  ? 'Отправка недоступна'
                  : conflict
                    ? 'Выберите версию черновика'
                    : trial
                      ? 'Напишите решение и нажмите «Запустить пробу». Результат не влияет на успеваемость.'
                      : 'Напишите решение и нажмите «Отправить на проверку»'
            }
            submitError={submitError}
            isConnectionLost={runStatus.isConnectionLost}
            runError={runStatus.error}
            logsState={logsState}
            // Во время запроса не выдаём ссылку на старую попытку за новую.
            action={
              isSubmitting ? null : submissionUncertain ? (
                <Link to={historyUrl} className={styles.reportLink}>
                  К истории →
                </Link>
              ) : (
                finishedRunId &&
                submissionId && (
                  <Link
                    to={historyUrl + '/' + submissionId}
                    state={{ title: lab.title }}
                    className={styles.reportLink}
                  >
                    Полный отчёт →
                  </Link>
                )
              )
            }
          />
        </section>
      </div>
    </div>
  );
};

export const WorkspacePage: React.FC = () => {
  const styles = useStyles();
  const { user } = useAuth();
  // id лабораторной берётся из адреса: /workspace/:labId
  const { labId } = useParams();
  const { lab, error, isNotFound, retry } = useLab(labId);
  const latest = useLatestSubmission(labId);

  // Запомненной лабораторной больше нет — забываем её, чтобы вкладка не вела на «не найдена»
  useEffect(() => {
    if (user && isNotFound && labId === readLastLabId(user.id)) saveLastLabId(user.id, null);
  }, [isNotFound, labId, user]);

  // Рабочее пространство открыли из шапки, без лабораторной в адресе
  if (!labId) {
    const lastLabId = user ? readLastLabId(user.id) : null;
    // replace: адрес /workspace не остаётся в истории, и «назад» не вернёт сюда снова
    if (lastLabId) return <Navigate to={`/workspace/${lastLabId}`} replace />;
    return (
      <div className={styles.stateMessage}>
        Выберите лабораторную, чтобы начать работу
        <Link to="/labs" className={styles.link}>
          К списку лабораторных
        </Link>
      </div>
    );
  }

  if (isNotFound) {
    return <div className={styles.stateMessage}>Лабораторная не найдена</div>;
  }

  if (error) {
    return (
      <div className={styles.stateMessage} role="alert">
        {error}
        <Button onClick={retry}>Повторить</Button>
      </div>
    );
  }

  if (latest.error) {
    return (
      <div className={styles.stateMessage} role="alert">
        Не удалось загрузить последнюю отправку. {latest.error}
        <Button onClick={latest.retry}>Повторить</Button>
      </div>
    );
  }

  // Ждём и задание, и последнюю отправку: от неё зависит, с какого кода начать
  if (lab === null || !latest.isLoaded) {
    return (
      <div className={styles.stateMessage}>
        <Spinner label="Загружаем задание..." />
      </div>
    );
  }

  if (!user) return null;

  // При смене пользователя или лабораторной содержимое создаётся заново
  return (
    <WorkspaceContent
      key={`${user.id}:${lab.id}`}
      lab={lab}
      userId={user.id}
      lastSubmission={latest.submission}
    />
  );
};
