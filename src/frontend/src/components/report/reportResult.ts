import { boardStateFromTest, mismatchedLeds } from '@/components/board/boardLayout';
import { stageLabels } from '@/components/workspace/runProgress';
import { HistoryItem, RunStatus } from '@/types';

// Настроение итога: от него зависят значок и цвета карточки
export type ResultTone = 'success' | 'warning' | 'error' | 'info' | 'pending';

export interface ResultText {
  tone: ResultTone;
  title: string;
  description: string;
}

const NOT_YOUR_FAULT = 'Это не ошибка решения.';

// Что не совпало в первом непройденном открытом тесте: «Не совпал светодиод LEDR3 в тесте 3.»
function firstMismatch(run: RunStatus): string {
  const test = run.tests.find((item) => !item.match);
  if (!test) return '';
  const names = mismatchedLeds(boardStateFromTest(test));
  const number = test.vector_index + 1;
  if (names.length === 1) return `Не совпал светодиод ${names[0]} в тесте ${number}.`;
  return `Не совпали светодиоды ${names.join(', ')} в тесте ${number}.`;
}

// Заголовок и пояснение итога проверки
export function describeResult(run: RunStatus | null): ResultText {
  const inProgress = 'Отчёт обновится сам, когда проверка закончится.';
  if (!run) return { tone: 'pending', title: 'Загружаем результат проверки', description: '' };
  if (run.state === 'not_started') {
    return { tone: 'info', title: 'Проверка не запускалась', description: '' };
  }
  if (run.state === 'queued') {
    return {
      tone: 'pending',
      title:
        run.queue_position === null
          ? 'Решение в очереди'
          : 'Место в очереди — ' + run.queue_position,
      description: inProgress,
    };
  }
  if (run.state === 'running') {
    const stage = run.stage ? stageLabels[run.stage] : 'Проверка';
    return { tone: 'pending', title: `${stage}...`, description: inProgress };
  }

  switch (run.result_status) {
    case 'passed':
      return {
        tone: 'success',
        title: 'Все проверки пройдены',
        description: 'Результаты совпали с эталоном во всех выполненных тестах.',
      };
    case 'mismatch':
      // Открытые тесты прошли, значит, не прошли только скрытые
      if (run.tests.length > 0 && run.tests.every((test) => test.match)) {
        return {
          tone: 'warning',
          title: 'Не пройдены дополнительные проверки',
          description: 'Во всех открытых тестах результаты совпали с эталоном.',
        };
      }
      return {
        tone: 'warning',
        title: 'Результат не совпал с ожидаемым',
        description: firstMismatch(run) || 'Для этой попытки нет открытых результатов.',
      };
    case 'build_error':
      return {
        tone: 'error',
        title: 'Ошибка сборки',
        description: 'Исправьте код по логу сборки. Тесты не запускались.',
      };
    case 'invalid_input':
      return {
        tone: 'error',
        title: 'Код не соответствует формату задания',
        description: 'Проверьте имя модуля и его порты. Сборка не запускалась.',
      };
    case 'board_error':
      return {
        tone: 'info',
        title: 'Проблема при прошивке или обмене со стендом',
        description: `${NOT_YOUR_FAULT} Показаны данные, полученные до сбоя.`,
      };
    case 'window_closed':
      return {
        tone: 'info',
        title: 'Время для запуска истекло',
        description: 'Проверка не началась. Выберите доступное время для новой отправки.',
      };
    case 'busy':
      return {
        tone: 'info',
        title: 'Стенд был занят',
        description: `${NOT_YOUR_FAULT} Попробуйте отправить его позже.`,
      };
    default:
      return {
        tone: 'info',
        title: 'Сбой платформы',
        description: `${NOT_YOUR_FAULT} Попробуйте отправить его позже.`,
      };
  }
}

export interface ResultStat {
  label: string;
  value: string;
}

// Числа справа в карточке итога: открытые примеры, дополнительные проверки, время
export function resultStats(run: RunStatus | null): ResultStat[] {
  if (!run || run.state !== 'finished') return [];
  const stats: ResultStat[] = [];
  const summary = run.summary;
  const publicPassed = run.tests.filter((test) => test.match).length;

  if (run.result_status === 'board_error' && summary) {
    // Проверка оборвалась: важнее, сколько тестов успели выполнить
    stats.push({ label: 'Выполнено тестов', value: `${summary.executed} из ${summary.planned}` });
  } else {
    if (run.tests.length > 0) {
      stats.push({ label: 'Открытые примеры', value: `${publicPassed} из ${run.tests.length}` });
    }
    // Скрытые тесты: всё, что выполнено, минус открытые
    const hiddenTotal = summary ? summary.executed - run.tests.length : 0;
    if (summary && hiddenTotal > 0) {
      const hiddenPassed = summary.passed - publicPassed;
      stats.push({ label: 'Дополнительные проверки', value: `${hiddenPassed} из ${hiddenTotal}` });
    }
  }

  if (run.elapsed_seconds > 0) {
    stats.push({ label: 'Время проверки', value: `${Math.round(run.elapsed_seconds)} сек` });
  }
  return stats;
}

// В списке нет отдельных векторов и подтверждения запуска на реальной плате.
export function shortResult(item: HistoryItem): Pick<ResultText, 'tone' | 'title'> {
  if (item.run_state === 'not_started') return { title: 'Не запускалась', tone: 'info' };
  if (item.run_state === 'queued') return { title: 'В очереди', tone: 'pending' };
  if (item.run_state === 'running') return { title: 'Идёт проверка', tone: 'pending' };
  switch (item.result_status) {
    case 'passed':
      return { title: 'Все тесты пройдены', tone: 'success' };
    case 'mismatch':
      return {
        title:
          item.open_total !== null && item.open_total > 0 && item.open_passed === item.open_total
            ? 'Не пройдены дополнительные проверки'
            : 'Результат не совпал',
        tone: 'warning',
      };
    case 'build_error':
      return { title: 'Ошибка сборки', tone: 'error' };
    case 'invalid_input':
      return { title: 'Неверный формат кода', tone: 'error' };
    case 'board_error':
      return { title: 'Сбой оборудования', tone: 'info' };
    case 'window_closed':
      return { title: 'Время для запуска истекло', tone: 'info' };
    case 'busy':
      return { title: 'Стенд был занят', tone: 'info' };
    case 'internal_error':
      return { title: 'Сбой платформы', tone: 'info' };
    default:
      return { title: 'Нет результата', tone: 'info' };
  }
}
