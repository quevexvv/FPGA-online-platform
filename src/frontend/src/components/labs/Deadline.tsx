import React, { useEffect, useState } from 'react';
import { makeStyles, tokens } from '@fluentui/react-components';

// Даты лабораторных отображаются по Томску, независимо от часового пояса браузера.
const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tomsk',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tomsk',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const useStyles = makeStyles({
  container: {
    display: 'inline-flex',
    flexDirection: 'column',
    gap: '2px',
  },
  today: {
    fontWeight: '600',
    color: tokens.colorStatusWarningForeground1,
  },
  expired: {
    fontWeight: '600',
    color: tokens.colorStatusDangerForeground1,
  },
  secondary: {
    color: tokens.colorNeutralForeground2,
  },
  note: {
    fontSize: '12px',
  },
});

interface DeadlineProps {
  date: string | null;
}

export const Deadline: React.FC<DeadlineProps> = ({ date }) => {
  const styles = useStyles();
  const [now, setNow] = useState(() => Date.now());

  // Часы нужны только для визуальной подсветки, а не для проверки доступа.
  useEffect(() => {
    if (!date) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [date]);

  if (date === null) {
    return <span className={styles.secondary}>Не установлен</span>;
  }

  const deadline = new Date(date);
  if (!Number.isFinite(deadline.getTime())) {
    return <span className={styles.secondary}>Дата недоступна</span>;
  }

  const dateLabel = dateFormatter.format(deadline);
  const timeLabel = timeFormatter.format(deadline);
  const isExpired = now >= deadline.getTime();
  const isToday = dateLabel === dateFormatter.format(now);
  const colorClass = isExpired ? styles.expired : isToday ? styles.today : undefined;

  return (
    <span className={styles.container}>
      <time dateTime={date} className={colorClass}>
        {dateLabel}, {timeLabel}
      </time>
      <span className={styles.note}>
        <span className={styles.secondary}>Томск</span>
        {isExpired ? (
          <span className={styles.expired}> · Срок истёк</span>
        ) : isToday ? (
          <span className={styles.today}> · Сегодня</span>
        ) : null}
      </span>
    </span>
  );
};
