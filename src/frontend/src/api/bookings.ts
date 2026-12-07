import { Booking, BookingCreate, BookingLab, BookingSlot, OwnBooking } from '@/types';
import { apiRequest, ApiConnectionError, getApiSessionVersion } from './client';

// Лабораторные с правилами бронирования и доступностью для текущего пользователя
export function getBookingLabs(): Promise<BookingLab[]> {
  return apiRequest<BookingLab[]>('/me/labs');
}

// Свободные интервалы за календарный день по Томску с учётом правил работы
export function getBookingSlots(date: string, labId: string): Promise<BookingSlot[]> {
  const params = new URLSearchParams({ date, lab_id: labId });
  return apiRequest<BookingSlot[]>(`/bookings/slots?${params}`);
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
