import { Booking, BookingCreate, BookingLab, BookingSlot } from '@/types';
import { apiRequest } from './client';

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
export function createBooking(data: BookingCreate): Promise<Booking> {
  return apiRequest<Booking>('/bookings', {
    method: 'POST',
    body: data,
    withCsrf: true,
  });
}

// Собственные брони. Нужны в том числе для проверки результата при потере ответа.
export function getMyBookings(): Promise<Booking[]> {
  return apiRequest<Booking[]>('/bookings/me');
}
