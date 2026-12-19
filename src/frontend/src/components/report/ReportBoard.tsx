import React, { useState } from 'react';
import { makeStyles, ToggleButton, tokens } from '@fluentui/react-components';
import type { TestPlayback } from '@/hooks/useTestPlayback';
import { RunFrameInfo } from '@/components/board/RunFrameInfo';
import { PlaybackControls } from '@/components/board/PlaybackControls';
import { FpgaBoard } from '@/components/board/FpgaBoard';
import {
  boardStateFromTest,
  isBitSet,
  isLedMismatch,
  ledColors,
  leds,
  MISMATCH_COLOR,
} from '@/components/board/boardLayout';
import { appTokens } from '@/theme/themes';
import { RunStatus, RunTest } from '@/types';
import { HardwareBadge } from './HardwareBadge';

const useStyles = makeStyles({
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
  },
  title: {
    margin: 0,
    fontSize: '16px',
    fontWeight: '700',
    color: tokens.colorNeutralForeground1,
  },
  mode: {
    display: 'flex',
    gap: '4px',
  },
  info: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '4px 12px',
    flexWrap: 'wrap',
    marginBottom: '8px',
  },
  tools: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px 20px',
    flexWrap: 'wrap',
    marginBottom: '16px',
  },
  board: {
    flex: '1 1 auto',
    minHeight: 0,
    maxHeight: '420px',
    margin: '16px 0',
  },
  footer: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px 24px',
  },
  legend: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px 20px',
    margin: 0,
    padding: 0,
    listStyle: 'none',
    fontSize: '13px',
    color: tokens.colorNeutralForeground2,
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  mismatchText: {
    margin: 0,
    fontSize: '13px',
    fontWeight: '600',
    color: appTokens.stepFailed,
  },
});

// Маленький светодиод для легенды: такой же, как на плате
const LegendLed: React.FC<{ fill: string; frame?: boolean }> = ({ fill, frame = false }) => (
  <svg width="16" height="20" viewBox="0 0 16 20" aria-hidden>
    <rect x="4.5" y="4.5" width="7" height="11" fill={fill} stroke="white" />
    {frame && (
      <rect
        x="0.75"
        y="0.75"
        width="14.5"
        height="18.5"
        rx="3.5"
        fill="none"
        stroke={MISMATCH_COLOR}
        strokeWidth="1.5"
      />
    )}
  </svg>
);

// Что не совпало: «LEDR3: ожидалось 1, получено 0»
function mismatchDetails(test: RunTest): string {
  const state = boardStateFromTest(test);
  return leds
    .filter((led) => isLedMismatch(state, led))
    .map(
      (led) =>
        `${led.name}: ожидалось ${isBitSet(state.expected, led.bit) ? 1 : 0}, ` +
        `получено ${isBitSet(state.dout, led.bit) ? 1 : 0}`,
    )
    .join('; ');
}

interface ReportBoardProps {
  run: RunStatus | null;
  className?: string;
  view: TestPlayback;
}

// Карточка с платой в отчёте: выбранный тест, легенда и что не совпало
export const ReportBoard: React.FC<ReportBoardProps> = ({ run, className, view }) => {
  const styles = useStyles();
  const { frame, playback, live } = view;
  const test = frame?.test;
  const [reference, setReference] = useState<RunTest | null>(null);
  // Выбор эталона действует только до смены кадра или начала воспроизведения.
  if (reference && (reference !== test || playback.playing)) setReference(null);
  const expected = reference !== null;
  const details = test ? mismatchDetails(test) : '';
  // У промежуточного измерения нет зачётного эталона. Значения из задания сюда не попадают.
  const result = frame?.state ?? null;
  const state = expected && result?.expected != null ? { ...result, dout: null } : result;

  function showExpected(value: boolean) {
    playback.pause();
    setReference(value ? (test ?? null) : null);
  }

  return (
    <section className={className} aria-labelledby="report-board-title">
      <div className={styles.header}>
        <h2 id="report-board-title" className={styles.title} aria-live="polite">
          {live
            ? 'Измерения во время проверки'
            : test
              ? `Открытый тест ${test.vector_index + 1}`
              : frame
                ? 'Измеренный выход'
                : 'Состояние платы'}
        </h2>
        <HardwareBadge run={run} />
      </div>

      <FpgaBoard className={styles.board} state={state} />

      {(view.hasSamples || view.error || view.missing) && (
        <div className={styles.info}>
          <RunFrameInfo view={view} />
        </div>
      )}
      {frame && !live && (
        <div className={styles.tools}>
          <div className={styles.mode} role="group" aria-label="Состояние выходов">
            <ToggleButton
              size="small"
              appearance={!expected ? 'primary' : 'outline'}
              checked={!expected}
              onClick={() => showExpected(false)}
            >
              Получено
            </ToggleButton>
            <ToggleButton
              size="small"
              appearance={expected ? 'primary' : 'outline'}
              disabled={!test}
              title={test ? 'Эталон из отчёта' : 'Сравнение доступно в зачётных точках'}
              checked={expected}
              onClick={() => showExpected(true)}
            >
              Ожидалось
            </ToggleButton>
          </div>
          <PlaybackControls playback={playback} />
        </div>
      )}

      {frame && !live && (
        <div className={styles.footer}>
          <ul className={styles.legend} aria-label="Обозначения">
            <li className={styles.legendItem}>
              <LegendLed fill={ledColors.red.on} />
              Горит
            </li>
            <li className={styles.legendItem}>
              <LegendLed fill={ledColors.red.off} />
              Погашен
            </li>
            {expected
              ? state &&
                state.mask !== 0x3ffff && (
                  <li className={styles.legendItem}>
                    <LegendLed fill="#85898F" />
                    Не проверяется
                  </li>
                )
              : test && (
                  <li className={styles.legendItem}>
                    <LegendLed fill={ledColors.red.off} frame />
                    Расхождение
                  </li>
                )}
          </ul>
          {details && <p className={styles.mismatchText}>{details}</p>}
        </div>
      )}
    </section>
  );
};
