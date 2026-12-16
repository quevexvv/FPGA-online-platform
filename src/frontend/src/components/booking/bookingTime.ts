import type { BookingSlot } from '@/types';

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
export function getTomskToday(now: number): Date {
  return new Date(`${tomskDateKey(new Date(now))}T00:00:00Z`);
}

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function formatBookingDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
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

// Предложение — часть реального свободного интервала, а не новый слот на сервере.
export interface BookingSuggestion {
  id: string;
  slot_id: string;
  starts_at: string;
  ends_at: string;
}

export function getBookingSuggestions(
  slots: BookingSlot[],
  minMinutes: number,
  maxMinutes: number,
): BookingSuggestion[] {
  const suggestions: BookingSuggestion[] = [];
  // 30 минут — только удобный вариант по умолчанию, не ограничение API.
  const preferredDuration = Math.max(minMinutes, Math.min(30, maxMinutes));
  for (const slot of [...slots].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))) {
    const bounds = getBookingBounds(slot, minMinutes);
    if (!bounds) continue;
    let start = bounds.earliest;
    while (start <= bounds.latest && suggestions.length < 3) {
      const duration = Math.min(preferredDuration, getMaximumDuration(slot, start, maxMinutes));
      if (duration < minMinutes) break;
      const end = start + duration * MINUTE_MS;
      suggestions.push({
        id: `${slot.slot_id}/${start}`,
        slot_id: slot.slot_id,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(end).toISOString(),
      });
      start = end;
    }
    if (suggestions.length >= 3) break;
  }
  return suggestions;
}

// Календарная дата хранится как полночь UTC. Смещение для границы суток
// вычисляем через Asia/Tomsk независимо от часового пояса компьютера.
export function tomskDayWindow(dateKey: string) {
  const day = Date.parse(dateKey + 'T00:00:00Z');
  function midnight(timestamp: number) {
    const [hour, minute] = formatBookingTime(timestamp).split(':').map(Number);
    return new Date(timestamp - (hour * 60 + minute) * MINUTE_MS).toISOString();
  }
  return { starts_at: midnight(day), ends_at: midnight(day + 24 * 60 * MINUTE_MS) };
}
