import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, Field, Select, Spinner } from '@fluentui/react-components';
import { getLabPolicy, type TeacherDraft } from '@/api/teacherLabs';
import { BookingDialog } from '@/components/booking/BookingDialog';
import { MyBookingCard } from '@/components/booking/MyBookingCard';
import type { useCurrentBooking } from '@/hooks/useCurrentBooking';
import type { OwnBooking } from '@/types';
import { useLoad } from './data';
import { loadLabList } from './queries';
import { LoadState } from './Shared';
import { useTeacherStyles } from './styles';

interface Props {
  now: number | null;
  own: ReturnType<typeof useCurrentBooking>;
  refresh: () => void;
}

function Reserve({
  lab,
  now,
  own,
  changed,
}: Omit<Props, 'refresh'> & { lab: TeacherDraft; changed: (booking: OwnBooking) => void }) {
  const s = useTeacherStyles();
  const [open, setOpen] = useState(false);
  const id = lab.lab_id;
  const policy = useLoad(useCallback(() => getLabPolicy(id), [id]));
  if (!policy.data) return <LoadState {...policy} />;
  const canBook = now !== null && !own.error && !own.isChecking && !own.booking;
  return (
    <div className={s.row}>
      <Button appearance="primary" disabled={!canBook} onClick={() => setOpen(true)}>
        Выбрать время
      </Button>
      <span className={s.muted}>
        От {policy.data.min_minutes} до {policy.data.max_minutes} мин · Томск
      </span>
      {now !== null && (
        <BookingDialog
          trial
          open={open}
          now={now}
          lab={{ lab_id: id, ...policy.data }}
          initialSuggestion={null}
          canBook={canBook}
          onOpenChange={setOpen}
          onSlotsChanged={own.refresh}
          onBooked={changed}
        />
      )}
    </div>
  );
}

export function TrialBooking({ now, own, refresh }: Props) {
  const s = useTeacherStyles();
  const labs = useLoad(loadLabList);
  const [params, setParams] = useSearchParams();
  const [message, setMessage] = useState<string | null>(null);
  const requested = params.get('lab');
  const current = own.booking;
  const value = current?.lab_id ?? requested ?? labs.data?.[0]?.lab_id;
  const lab = labs.data?.find((row) => row.lab_id === value);
  function changed(booking: OwnBooking) {
    own.accept(booking);
    refresh();
    setMessage(booking.state === 'cancelled' ? 'Бронь отменена.' : null);
  }
  return (
    <section className={s.card} aria-labelledby="trial-booking">
      <h1 className={s.title} id="trial-booking">
        Бронь для пробного запуска
      </h1>
      {message && (
        <p role="status" className={s.text}>
          {message}
        </p>
      )}
      {own.error && <LoadState error={own.error} retry={own.refresh} />}
      {current ? (
        <>
          <MyBookingCard
            key={current.booking_id}
            trial
            now={now}
            booking={current}
            labTitle={lab?.content.title}
            disabled={!!own.error || own.isChecking}
            onChanged={changed}
            onError={(text) => {
              setMessage(text);
              own.refresh();
              refresh();
            }}
          />
          {lab && (
            <Link className={s.link} to={'/teacher/labs/' + current.lab_id + '/trial'}>
              Открыть пробный запуск
            </Link>
          )}
          {requested && requested !== current.lab_id && (
            <p className={s.muted}>У вас уже есть бронь для другой работы.</p>
          )}
        </>
      ) : !own.isLoaded ? (
        !own.error && <Spinner label="Проверяем бронь…" />
      ) : !labs.data ? (
        <LoadState {...labs} />
      ) : !labs.data.length ? (
        <Link className={s.link} to="/teacher/labs/new">
          Создать лабораторную для пробного запуска
        </Link>
      ) : (
        <>
          <Field label="Лабораторная для пробы">
            <Select
              value={lab?.lab_id ?? ''}
              onChange={(_, d) => {
                setParams({ lab: d.value }, { replace: true });
                setMessage(null);
              }}
            >
              {!lab && (
                <option value="" disabled>
                  Выберите свою лабораторную
                </option>
              )}
              {labs.data.map((row) => (
                <option key={row.lab_id} value={row.lab_id}>
                  {row.content.title}
                </option>
              ))}
            </Select>
          </Field>
          {lab &&
            (lab.content.vectors.length || lab.active_id ? (
              <Reserve key={lab.lab_id} lab={lab} now={now} own={own} changed={changed} />
            ) : (
              <Link className={s.link} to={'/teacher/labs/' + lab.lab_id}>
                Добавьте хотя бы один тест в черновик
              </Link>
            ))}
          <p className={s.muted}>
            Можно проверить сохранённый черновик до публикации. Пробный запуск не влияет на
            успеваемость студентов.
          </p>
        </>
      )}
    </section>
  );
}
