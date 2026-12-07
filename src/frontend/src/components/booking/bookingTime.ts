import { BookingSlot } from '@/types';

const tomskDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tomsk',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const tomskTimeFormatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tomsk',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function tomskDateKey(value: Date): string {
  const parts = tomskDateFormatter.formatToParts(value);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

// Календарь хранит именно день Томска, в виде даты с полуночью UTC.
export function getTomskToday(): Date {
  return new Date(`${tomskDateKey(new Date())}T00:00:00Z`);
}

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function formatBookingDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

// Моменты времени из API переводим в часы и минуты по Томску.
export function slotLabel(slot: Pick<BookingSlot, 'starts_at' | 'ends_at'>): string {
  const start = new Date(slot.starts_at);
  const end = new Date(slot.ends_at);
  const startLabel = formatBookingTime(start);
  const endLabel = formatBookingTime(end);
  const endDay = tomskDateKey(start) !== tomskDateKey(end) ? ' следующего дня' : '';
  return `${startLabel} – ${endLabel}${endDay}`;
}

const MINUTE_MS = 60_000;

// Находим первое и последнее допустимое начало брони с точностью до минуты.
export function getBookingBounds(slot: BookingSlot, minMinutes: number) {
  const earliest = Math.ceil(Date.parse(slot.starts_at) / MINUTE_MS) * MINUTE_MS;
  const latest =
    Math.floor((Date.parse(slot.ends_at) - minMinutes * MINUTE_MS) / MINUTE_MS) * MINUTE_MS;

  if (!Number.isFinite(earliest) || !Number.isFinite(latest) || earliest > latest) return null;
  return { earliest, latest };
}

export function formatBookingTime(value: Date | number): string {
  return tomskTimeFormatter.format(value);
}

// Начало из поля HH:MM переводим в абсолютный момент относительно начала интервала.
// Часовой пояс берём из того же форматтера, что используется при отображении времени.
export function getBookingStart(earliest: number, time: string): number | null {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  const [baseHours, baseMinutes] = formatBookingTime(earliest).split(':').map(Number);
  const offset = (hours - baseHours) * 60 + minutes - baseMinutes;
  return earliest + offset * MINUTE_MS;
}

export function getMaximumDuration(
  slot: BookingSlot,
  startsAt: number,
  maxMinutes: number,
): number {
  return Math.min(maxMinutes, Math.floor((Date.parse(slot.ends_at) - startsAt) / MINUTE_MS));
}

export function bookingLabel(booking: Pick<BookingSlot, 'starts_at' | 'ends_at'>): string {
  const day = new Date(`${tomskDateKey(new Date(booking.starts_at))}T00:00:00Z`);
  return `${formatBookingDate(day)}, ${slotLabel(booking)} (Томск)`;
}
