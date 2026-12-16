import {
  getTomskToday,
  toDateKey,
  formatBookingTime,
  tomskDayWindow,
} from '../components/booking/bookingTime.ts';

export function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const instant = Date.parse(iso);
  return toDateKey(getTomskToday(instant)) + 'T' + formatBookingTime(instant);
}

// datetime-local содержит календарные значения Томска независимо от часового пояса ОС.
export function readDeadline(value: string, original: string | null) {
  if (!value) return null;
  if (original && toLocalInput(original) === value) return original;
  const [day, time] = value.split('T');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || day < '0001-01-01')
    throw new Error('Проверьте срок сдачи');
  const [hour, minute] = time.split(':').map(Number);
  const result = new Date(
    Date.parse(tomskDayWindow(day).starts_at) + (60 * hour + minute) * 60_000,
  ).toISOString();
  if (toLocalInput(result) !== value) throw new Error('Проверьте срок сдачи');
  return result;
}

const formatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tomsk',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export const tomsk = (iso: string) => formatter.format(new Date(iso));
