import { ApiConnectionError } from './client';

export type PageOptions = { limit?: number; offset?: number };

export function pageParams({ limit = 50, offset = 0 }: PageOptions = {}) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new RangeError('Некорректные параметры страницы');
  }
  return new URLSearchParams({ limit: String(limit), offset: String(offset) });
}

export function invalid(): never {
  throw new ApiConnectionError('invalid-response');
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// Списки назначений и попыток из SQLite могут содержать UTC без суффикса.
export function readTimestamp(value: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) invalid();
  const iso = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : value + 'Z';
  if (!Number.isFinite(Date.parse(iso))) invalid();
  return iso;
}

export function nullableTimestamp(value: string | null): string | null {
  return value === null ? null : readTimestamp(value);
}

export function requireList<T>(value: T[]): T[] {
  if (!Array.isArray(value)) invalid();
  return value;
}
