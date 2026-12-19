import { ApiConnectionError, ApiError } from './client';

// Только временные сбои: повторяем чтение, но не операции создания данных.
export function isTemporaryApiError(error: unknown): boolean {
  return (
    error instanceof ApiConnectionError ||
    (error instanceof ApiError &&
      (error.status >= 500 || error.status === 408 || error.status === 429))
  );
}

// Не выводим произвольные детали сервера: они могут быть техническими.
export function describeApiError(error: unknown, fallback: string): string {
  if (error instanceof ApiConnectionError) return error.message;
  if (error instanceof ApiError) {
    if (error.status >= 500) return 'Сервис временно недоступен. Попробуйте позже';
    switch (error.status) {
      case 401:
        return 'Сессия истекла. Войдите снова';
      case 403:
        if (error.message === 'Invalid CSRF token')
          return 'Не удалось подтвердить безопасность запроса. Обновите страницу';
        if (error.message === 'Origin is not allowed')
          return 'Сервер отклонил запрос с этого адреса';
        return 'Недостаточно прав для выполнения запроса';
      case 404:
        return 'Запрошенные данные не найдены';
      case 409:
        return 'Данные изменились. Обновите их и проверьте ещё раз';
      case 422:
        return 'Сервер отклонил введённые данные';
      case 408:
        return 'Сервер не ответил вовремя';
      case 429:
        return 'Слишком много запросов. Попробуйте позже';
    }
  }
  return fallback;
}

// При потере ответа POST мог уже выполниться на сервере.
export function isMutationOutcomeUnknown(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500 || error.status === 408;
}
