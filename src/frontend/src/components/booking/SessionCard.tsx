import React, { useEffect, useRef, useState } from 'react';
import { Button, makeStyles, Spinner, tokens } from '@fluentui/react-components';
import { CheckmarkCircle24Regular, Timer24Regular, Warning24Regular } from '@fluentui/react-icons';
import { BoardStatus } from '@/types';
import type { ServerClock } from '@/hooks/useBoardStatus';

const useStyles = makeStyles({
  card: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '24px',
    padding: '28px 32px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusXLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    flexWrap: 'wrap',
  },
  label: {
    margin: '0 0 12px',
    fontSize: '12px',
    fontWeight: '600',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: tokens.colorNeutralForeground2,
  },
  description: {
    margin: '6px 0 0',
    fontSize: '14px',
    color: tokens.colorNeutralForeground2,
  },
  endTime: {
    maxWidth: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  timeLabel: {
    fontSize: '13px',
    color: tokens.colorNeutralForeground2,
  },
  timeValue: {
    fontSize: '20px',
    fontWeight: '600',
    color: tokens.colorStatusWarningForeground1,
  },
  countdown: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '28px',
    fontWeight: '700',
    fontVariantNumeric: 'tabular-nums',
    color: tokens.colorStatusWarningForeground1,
  },
  free: {
    margin: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '20px',
    fontWeight: '600',
    color: tokens.colorStatusSuccessForeground1,
  },
  busy: {
    margin: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '20px',
    fontWeight: '600',
    color: tokens.colorStatusWarningForeground1,
  },
  unavailable: {
    margin: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '20px',
    fontWeight: '600',
    color: tokens.colorStatusDangerForeground1,
  },
});

const tomskDateTime = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tomsk',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// 765 секунд → 12:45, 3723 секунды → 1:02:03.
function formatRemaining(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return hours > 0 ? `${hours}:${mmss}` : mmss;
}

interface SessionCountdownProps {
  endsAt: string;
  clock: ServerClock;
  onElapsed: () => void;
}

const SessionCountdown: React.FC<SessionCountdownProps> = ({ endsAt, clock, onElapsed }) => {
  const styles = useStyles();
  const [tick, setTick] = useState(() => performance.now());
  const refreshedEnd = useRef<string | null>(null);

  // Каждый ответ API уточняет серверное время, между ответами измеряем только прошедшее время.
  const serverNow = clock.serverTimeAtReceipt + Math.max(0, tick - clock.receivedAt);
  const remaining = Math.max(0, Math.ceil((Date.parse(endsAt) - serverNow) / 1000));
  const elapsed = remaining === 0;

  useEffect(() => {
    if (elapsed) return;
    // Чаще проверяем границу секунды, но отображаем только целые секунды.
    const timerId = window.setInterval(() => setTick(performance.now()), 250);
    return () => window.clearInterval(timerId);
  }, [elapsed]);

  useEffect(() => {
    // Даже после достижения нуля «свободна» показывает только сервер.
    // Один внеочередной GET на конец брони, затем продолжается обычный опрос.
    if (elapsed && refreshedEnd.current !== endsAt) {
      refreshedEnd.current = endsAt;
      onElapsed();
    }
  }, [elapsed, endsAt, onElapsed]);

  return (
    <div className={styles.endTime}>
      {elapsed ? (
        <>
          <span className={styles.timeLabel}>Время брони истекло</span>
          <span className={styles.timeValue}>Ожидаем освобождения стенда</span>
        </>
      ) : (
        <>
          <span className={styles.timeLabel}>До окончания брони:</span>
          <span className={styles.countdown} role="timer" aria-live="off">
            <Timer24Regular aria-hidden />
            {formatRemaining(remaining)}
          </span>
          <span className={styles.timeLabel}>
            До {tomskDateTime.format(new Date(endsAt))} (Томск)
          </span>
        </>
      )}
    </div>
  );
};

interface SessionCardProps {
  status: BoardStatus | null;
  clock: ServerClock | null;
  error: string | null;
  isRefreshing: boolean;
  onRetry: () => void;
}

// Состояние платы определяется исключительно ответом /board/status.
export const SessionCard: React.FC<SessionCardProps> = ({
  status,
  clock,
  error,
  isRefreshing,
  onRetry,
}) => {
  const styles = useStyles();
  const session = status?.current_session;
  const endsAt = status?.session_ends_at;

  return (
    <section className={styles.card} aria-label="Состояние стенда">
      <div aria-live="polite">
        <p className={styles.label}>Состояние стенда</p>
        {error ? (
          <>
            <h2 className={styles.unavailable}>
              <Warning24Regular aria-hidden />
              Не удалось получить статус
            </h2>
            <p className={styles.description}>{error}</p>
          </>
        ) : !status ? (
          <Spinner size="small" label="Проверяем состояние стенда..." />
        ) : status.state === 'unavailable' ? (
          <>
            <h2 className={styles.unavailable}>
              <Warning24Regular aria-hidden />
              Плата недоступна
            </h2>
            <p className={styles.description}>Сервер не подтверждает доступность стенда.</p>
          </>
        ) : status.state === 'free' ? (
          <>
            <h2 className={styles.free}>
              <CheckmarkCircle24Regular aria-hidden />
              Плата свободна
            </h2>
            <p className={styles.description}>
              {status.released_at
                ? `Освободилась: ${tomskDateTime.format(new Date(status.released_at))} (Томск)`
                : 'Нет активной сессии'}
            </p>
          </>
        ) : (
          <>
            <h2 className={styles.busy}>
              <Timer24Regular aria-hidden />
              Плата занята
            </h2>
            <p className={styles.description}>
              {session?.mine
                ? 'Ваша сессия'
                : session
                  ? 'Сессия другого пользователя'
                  : 'Стенд используется, время окончания неизвестно'}
            </p>
          </>
        )}
      </div>

      {error ? (
        <Button appearance="secondary" disabled={isRefreshing} onClick={onRetry}>
          {isRefreshing ? 'Обновляем...' : 'Повторить'}
        </Button>
      ) : status?.state === 'busy' && endsAt && clock ? (
        <SessionCountdown endsAt={endsAt} clock={clock} onElapsed={onRetry} />
      ) : null}
    </section>
  );
};
