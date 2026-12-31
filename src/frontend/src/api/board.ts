import { BoardStatus, Booking } from '@/types';
import { apiRequest, ApiConnectionError } from './client';

function isDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isNullableDate(value: unknown): boolean {
  return value === null || isDate(value);
}

export function isBooking(value: Booking): boolean {
  return (
    typeof value?.mine === 'boolean' &&
    (value.mine
      ? typeof value.booking_id === 'string' && typeof value.lab_id === 'string'
      : value.booking_id === null && value.lab_id === null) &&
    isDate(value.starts_at) &&
    isDate(value.ends_at) &&
    Date.parse(value.ends_at) > Date.parse(value.starts_at) &&
    ['reserved', 'active', 'finished', 'no_show', 'cancelled'].includes(value.state)
  );
}

// Не подменяем некорректный ответ сервера состоянием «плата свободна».
export async function getBoardStatus(): Promise<BoardStatus> {
  const status = await apiRequest<BoardStatus>('/board/status');
  if (
    !status ||
    !['free', 'busy', 'unavailable'].includes(status.state) ||
    !isDate(status.server_time) ||
    !isNullableDate(status.session_ends_at) ||
    !isNullableDate(status.released_at) ||
    !isNullableDate(status.updated_at) ||
    !(status.current_session === null || isBooking(status.current_session))
  ) {
    throw new ApiConnectionError('invalid-response');
  }
  return status;
}
