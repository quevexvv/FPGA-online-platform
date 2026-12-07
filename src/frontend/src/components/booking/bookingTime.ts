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
export function slotLabel(slot: BookingSlot): string {
  const start = new Date(slot.starts_at);
  const end = new Date(slot.ends_at);
  const startLabel = tomskTimeFormatter.format(start);
  const endLabel = tomskTimeFormatter.format(end);
  const endDay = tomskDateKey(start) !== tomskDateKey(end) ? ' следующего дня' : '';
  return `${startLabel} – ${endLabel}${endDay}`;
}
