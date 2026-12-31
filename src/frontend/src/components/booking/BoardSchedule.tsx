import { useEffect, useId, useState } from 'react';
import { Button, Field, Input, Spinner, makeStyles, tokens } from '@fluentui/react-components';
import { CalendarLtr20Regular } from '@fluentui/react-icons';
import { getSchedule } from '@/api/bookings';
import { describeApiError } from '@/api/errorMessages';
import type { Booking } from '@/types';
import { slotLabel, tomskDayWindow } from './bookingTime';

const useStyles = makeStyles({
  section: { borderTop: '1px solid ' + tokens.colorNeutralStroke2, paddingTop: '16px' },
  toolbar: {
    display: 'flex',
    gap: '12px',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
    marginBottom: '12px',
  },
  list: { display: 'flex', flexWrap: 'wrap', gap: '8px', listStyle: 'none', padding: 0, margin: 0 },
  row: {
    display: 'flex',
    gap: '12px',
    flexWrap: 'wrap',
    padding: '10px 14px',
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusMedium,
  },
  note: { color: tokens.colorNeutralForeground2, margin: '12px 0', fontSize: '13px' },
  own: { fontWeight: tokens.fontWeightSemibold, color: tokens.colorBrandForeground1 },
});

function ScheduleRows({ day }: { day: string }) {
  const styles = useStyles();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const range = tomskDayWindow(day);
  useEffect(() => {
    let stopped = false;
    let loading = false;
    const load = async () => {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const rows = await getSchedule(tomskDayWindow(day));
        if (stopped) return;
        setBookings(
          rows.filter(
            (row) => row.state === 'reserved' || row.state === 'active' || row.state === 'finished',
          ),
        );
        setError(null);
      } catch (err) {
        if (!stopped) setError(describeApiError(err, 'Не удалось получить расписание'));
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = window.setInterval(load, 30000);
    document.addEventListener('visibilitychange', load);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [day, revision]);
  if (error)
    return (
      <div role="alert">
        {error}{' '}
        <Button
          size="small"
          onClick={() => {
            setBookings(null);
            setError(null);
            setRevision((n) => n + 1);
          }}
        >
          Повторить
        </Button>
      </div>
    );
  if (!bookings) return <Spinner size="small" label="Загружаем расписание…" />;
  if (!bookings.length) return <p className={styles.note}>На эту дату нет броней.</p>;
  return (
    <ul className={styles.list} aria-label="Занятые интервалы">
      {bookings.map((row) => {
        const start = Math.max(Date.parse(row.starts_at), Date.parse(range.starts_at));
        const end = Math.min(Date.parse(row.ends_at), Date.parse(range.ends_at));
        if (start >= end) return null;
        const label = slotLabel({
          starts_at: new Date(start).toISOString(),
          ends_at: new Date(end).toISOString(),
        });
        return (
          <li key={row.starts_at + '/' + row.ends_at} className={styles.row}>
            <strong>{label}</strong>
            <span className={row.mine ? styles.own : undefined}>
              {row.mine ? 'Моя бронь' : row.state === 'finished' ? 'Завершена' : 'Занято'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// Занятые интервалы доступны отдельно от карточек со свободным временем.
export function BoardSchedule({
  today,
  bookingId,
  readOnly = false,
}: {
  today: string;
  bookingId?: string;
  readOnly?: boolean;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(readOnly);
  const [selected, setSelected] = useState<string | null>(null);
  const day = selected && selected >= today ? selected : today;
  const id = useId();
  return (
    <section className={styles.section}>
      <div className={styles.toolbar}>
        <Button
          icon={<CalendarLtr20Regular />}
          appearance="subtle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Скрыть занятость стенда' : 'Занятость стенда'}
        </Button>
      </div>
      <div id={id} hidden={!open}>
        {open && (
          <>
            <div className={styles.toolbar}>
              <Field label="Дата (Томск)">
                <Input
                  type="date"
                  min={today}
                  value={day}
                  onChange={(_, data) => {
                    if (/^\d{4}-\d{2}-\d{2}$/.test(data.value) && data.value >= today)
                      setSelected(data.value);
                    if (!data.value) setSelected(null);
                  }}
                />
              </Field>
              <Button disabled={day === today} onClick={() => setSelected(null)}>
                Сегодня
              </Button>
            </div>
            <ScheduleRows key={day + '/' + (bookingId ?? '')} day={day} />
            <p className={styles.note}>
              {readOnly
                ? 'Время указано по Томску. Расписание доступно только для просмотра.'
                : 'Здесь показаны брони. Доступное время для выбранной работы указано в разделе бронирования.'}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
