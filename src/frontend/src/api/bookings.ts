import { Booking, BookingCreate, BookingLab, BookingSlot, OwnBooking } from '@/types';
import { isBooking } from './board';
import { apiRequest, ApiConnectionError, getApiSessionVersion } from './client';

// Лабораторные с правилами бронирования и доступностью для текущего пользователя
export async function getBookingLabs(): Promise<BookingLab[]> {
  const labs = await apiRequest<BookingLab[]>('/me/labs');
  if (
    !Array.isArray(labs) ||
    !labs.every(
      (lab) =>
        typeof lab?.lab_id === 'string' &&
        !!lab.lab_id &&
        typeof lab.title === 'string' &&
        [null, 'deadline', 'previous_lab'].includes(lab.blocked_reason) &&
        Number.isInteger(lab.min_minutes) &&
        lab.min_minutes > 0 &&
        Number.isInteger(lab.max_minutes) &&
        lab.max_minutes >= lab.min_minutes,
    )
  )
    throw new ApiConnectionError('invalid-response');
  return labs;
}

// Свободные интервалы за календарный день по Томску с учётом правил работы
export async function getBookingSlots(date: string, labId?: string): Promise<BookingSlot[]> {
  const params = new URLSearchParams({ date });
  // Проба возможна до публикации. Ученический фильтр lab_id здесь неприменим.
  if (labId !== undefined) params.set('lab_id', labId);
  const slots = await apiRequest<BookingSlot[]>(`/bookings/slots?${params}`);
  if (
    !Array.isArray(slots) ||
    !slots.every(
      (slot) =>
        typeof slot?.slot_id === 'string' &&
        !!slot.slot_id &&
        slot.available === true &&
        typeof slot.starts_at === 'string' &&
        typeof slot.ends_at === 'string' &&
        Date.parse(slot.ends_at) > Date.parse(slot.starts_at),
    )
  )
    throw new ApiConnectionError('invalid-response');
  return slots;
}

// Создаём бронь в выбранном свободном интервале.
export async function createBooking(data: BookingCreate): Promise<OwnBooking> {
  return requireOwnBooking(
    await apiRequest<Booking>('/bookings', {
      method: 'POST',
      body: data,
      withCsrf: true,
    }),
  );
}

function requireOwnBooking(booking: Booking): OwnBooking {
  if (
    booking?.mine !== true ||
    typeof booking.booking_id !== 'string' ||
    !booking.booking_id ||
    typeof booking.lab_id !== 'string' ||
    !booking.lab_id ||
    typeof booking.starts_at !== 'string' ||
    typeof booking.ends_at !== 'string' ||
    !Number.isFinite(Date.parse(booking.starts_at)) ||
    !(Date.parse(booking.ends_at) > Date.parse(booking.starts_at)) ||
    !['reserved', 'active', 'finished', 'no_show', 'cancelled'].includes(booking.state)
  ) {
    throw new ApiConnectionError('invalid-response');
  }
  return booking as OwnBooking;
}

// Статус определяет сервер, в том числе когда бронь становится пропущенной.
export function isCurrentBooking(booking: Booking): boolean {
  return booking.state === 'reserved' || booking.state === 'active';
}

// Не ограничиваем поиск последними 20 записями: среди них могут быть отменённые брони.
export async function getCurrentBooking(): Promise<OwnBooking | null> {
  const limit = 100;
  const sessionVersion = getApiSessionVersion();
  const seen = new Set<string>();
  for (let offset = 0; ; offset += limit) {
    const bookings = await apiRequest<Booking[]>(`/bookings/me?limit=${limit}&offset=${offset}`);
    if (sessionVersion !== getApiSessionVersion()) {
      throw new ApiConnectionError('invalid-response');
    }
    if (!Array.isArray(bookings)) throw new ApiConnectionError('invalid-response');
    const ownBookings = bookings.map(requireOwnBooking);
    // Если сервер перестал соблюдать offset, не зацикливаем запросы.
    if (ownBookings.length > 0 && ownBookings.every((booking) => seen.has(booking.booking_id))) {
      throw new ApiConnectionError('invalid-response');
    }
    ownBookings.forEach((booking) => seen.add(booking.booking_id));
    const current = ownBookings.find(isCurrentBooking);
    if (current) return current;
    if (bookings.length < limit) return null;
  }
}

export async function cancelBooking(bookingId: string): Promise<OwnBooking> {
  const booking = requireOwnBooking(
    await apiRequest<Booking>(`/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'DELETE',
      withCsrf: true,
    }),
  );
  if (booking.booking_id !== bookingId || booking.state !== 'cancelled') {
    throw new ApiConnectionError('invalid-response');
  }
  return booking;
}

export async function checkInBooking(bookingId: string): Promise<OwnBooking> {
  const booking = requireOwnBooking(
    await apiRequest<Booking>(`/bookings/${encodeURIComponent(bookingId)}/check-in`, {
      method: 'POST',
      withCsrf: true,
    }),
  );
  if (booking.booking_id !== bookingId || booking.state !== 'active') {
    throw new ApiConnectionError('invalid-response');
  }
  return booking;
}

type BookingInterval = Pick<Booking, 'starts_at' | 'ends_at'>;

// Расписание только для просмотра. Для выбора брони используем /bookings/slots.
export async function getSchedule(window: BookingInterval): Promise<Booking[]> {
  const params = new URLSearchParams({ starts_at: window.starts_at, ends_at: window.ends_at });
  const rows = await apiRequest<Booking[]>('/bookings?' + params);
  if (!Array.isArray(rows) || !rows.every(isBooking))
    throw new ApiConnectionError('invalid-response');
  return rows;
}

// Отдельный вариант API для брони по точному времени без slot_id.
// Не вызываем автоматически после сбоя POST /bookings, чтобы не создать дубль.
export async function reserveLabInterval(
  labId: string,
  interval: BookingInterval,
): Promise<OwnBooking> {
  return reserveInterval('/labs/' + encodeURIComponent(labId) + '/bookings', labId, interval);
}

export function reserveTrial(data: BookingCreate) {
  const path = '/teacher/labs/' + encodeURIComponent(data.lab_id) + '/trial-bookings';
  return reserveInterval(path, data.lab_id, data);
}

async function reserveInterval(path: string, labId: string, interval: BookingInterval) {
  const { starts_at, ends_at } = interval;
  const booking = requireOwnBooking(
    await apiRequest<Booking>(path, {
      method: 'POST',
      withCsrf: true,
      body: { starts_at, ends_at },
    }),
  );
  if (
    booking.lab_id !== labId ||
    Date.parse(booking.starts_at) !== Date.parse(starts_at) ||
    Date.parse(booking.ends_at) !== Date.parse(ends_at) ||
    !isCurrentBooking(booking)
  )
    throw new ApiConnectionError('invalid-response');
  return booking;
}
