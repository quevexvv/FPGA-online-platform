import React from 'react';
import { Button, makeStyles, Spinner, tokens } from '@fluentui/react-components';
import { CheckmarkCircle24Regular, Timer24Regular, Warning24Regular } from '@fluentui/react-icons';
import { BoardStatus } from '@/types';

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

interface SessionCardProps {
  status: BoardStatus | null;
  error: string | null;
  isRefreshing: boolean;
  onRetry: () => void;
}

// Состояние платы определяется исключительно ответом /board/status.
export const SessionCard: React.FC<SessionCardProps> = ({
  status,
  error,
  isRefreshing,
  onRetry,
}) => {
  const styles = useStyles();
  const session = status?.current_session;
  const endsAt = status?.session_ends_at;
  const hasFutureEnd = status && endsAt && Date.parse(endsAt) > Date.parse(status.server_time);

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
      ) : status?.state === 'busy' && endsAt ? (
        <div className={styles.endTime}>
          <span className={styles.timeLabel}>
            {hasFutureEnd ? 'Окончание брони (Томск):' : 'Время брони истекло'}
          </span>
          <span className={styles.timeValue}>
            {hasFutureEnd ? tomskDateTime.format(new Date(endsAt)) : 'Ожидаем освобождения стенда'}
          </span>
        </div>
      ) : null}
    </section>
  );
};
