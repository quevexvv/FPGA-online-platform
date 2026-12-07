import { BookingLab, BookingSlot } from '@/types';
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
