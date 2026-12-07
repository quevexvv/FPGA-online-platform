// Все запросы к бэкенду идут через /api
const API_BASE = '/api';
const CSRF_STORAGE_KEY = 'csrf_token';
const REQUEST_TIMEOUT_MS = 20_000;

export interface ValidationIssue {
  loc: (string | number)[];
  msg: string;
  type: string;
}

// Сервер ответил HTTP-ошибкой
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly validationIssues: ValidationIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// Не удалось получить корректный ответ от API
export class ApiConnectionError extends Error {
  constructor(public readonly kind: 'network' | 'timeout' | 'invalid-response') {
    const messages = {
      network: 'Не удалось связаться с сервером',
      timeout: 'Сервер не ответил вовремя',
      'invalid-response': 'Сервер вернул некорректный ответ',
    };

    super(messages[kind]);
    this.name = 'ApiConnectionError';
  }
}

export const csrfStorage = {
  get: () => sessionStorage.getItem(CSRF_STORAGE_KEY),
  set: (token: string) => sessionStorage.setItem(CSRF_STORAGE_KEY, token),
  clear: () => sessionStorage.removeItem(CSRF_STORAGE_KEY),
};

let sessionVersion = 0;
let hasActiveSession = false;

// Версия локальной сессии для защиты от запоздавших ответов API.
export function getApiSessionVersion(): number {
  return sessionVersion;
}

const sessionExpiredListeners = new Set<() => void>();

// Обновляем состояние сессии при входе или выходе
export function setApiSessionActive(active: boolean) {
  sessionVersion += 1;
  hasActiveSession = active;

  if (!active) {
    try {
      csrfStorage.clear();
    } catch {
      // Хранилище может быть недоступно
    }
  }
}

// Подписка на событие истечения сессии
export function subscribeToSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);

  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

// Уведомляем приложение об истечении сессии
function notifySessionExpired(requestVersion: number) {
  if (!hasActiveSession || requestVersion !== sessionVersion) {
    return;
  }

  setApiSessionActive(false);

  sessionExpiredListeners.forEach((listener) => listener());
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  withCsrf?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidationIssue(value: unknown): value is ValidationIssue {
  return (
    isRecord(value) &&
    Array.isArray(value.loc) &&
    value.loc.every((part) => typeof part === 'string' || typeof part === 'number') &&
    typeof value.msg === 'string' &&
    typeof value.type === 'string'
  );
}

// FastAPI возвращает detail в виде строки или массива ошибок валидации
async function readApiError(response: Response, signal: AbortSignal): Promise<ApiError> {
  try {
    const data: unknown = await response.json();

    if (isRecord(data)) {
      if (typeof data.detail === 'string') {
        return new ApiError(response.status, data.detail);
      }

      if (Array.isArray(data.detail)) {
        const issues = data.detail.filter(isValidationIssue);

        return new ApiError(response.status, 'Ошибка валидации данных', issues);
      }
    }
  } catch (error) {
    if (signal.aborted) throw error;

    // Например, прокси вернул HTML вместо JSON
  }

  return new ApiError(response.status, `Ошибка сервера: ${response.status}`);
}

// Получаем CSRF-токен из хранилища или восстанавливаем через API
async function getCsrfToken(requestVersion: number): Promise<string> {
  const saved = csrfStorage.get();

  if (saved) return saved;

  const result = await sendRequest<{ csrf_token: string } | null>('/auth/csrf', {}, requestVersion);

  // Не сохраняем токен, если сессия успела измениться
  if (requestVersion !== sessionVersion) {
    throw new ApiError(401, 'Сессия изменилась');
  }

  const csrf_token = result?.csrf_token;

  if (typeof csrf_token !== 'string' || !csrf_token) {
    throw new ApiConnectionError('invalid-response');
  }

  csrfStorage.set(csrf_token);

  return csrf_token;
}

// Выполняем один HTTP-запрос с ограничением времени ожидания
async function sendRequest<T>(
  path: string,
  options: RequestOptions,
  requestVersion: number,
): Promise<T> {
  const { method = 'GET', body, withCsrf = false } = options;

  const headers: Record<string, string> = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (withCsrf) {
    headers['X-CSRF-Token'] = await getCsrfToken(requestVersion);

    if (requestVersion !== sessionVersion) {
      throw new ApiError(401, 'Сессия изменилась');
    }
  }

  const requestBody = body === undefined ? undefined : JSON.stringify(body);

  const controller = new AbortController();

  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: requestBody,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw await readApiError(response, controller.signal);
    }

    // 204 No Content: сервер ничего не вернул
    if (response.status === 204) {
      return undefined as T;
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new ApiConnectionError('invalid-response');
      }

      throw error;
    }
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiConnectionError('timeout');
    }

    if (error instanceof ApiError || error instanceof ApiConnectionError) {
      throw error;
    }

    throw new ApiConnectionError('network');
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// Общий способ обращения к API
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const requestVersion = sessionVersion;

  try {
    try {
      return await sendRequest<T>(path, options, requestVersion);
    } catch (error) {
      // Повторяем запрос только при ошибке CSRF
      // и только в пределах той же сессии
      if (
        requestVersion === sessionVersion &&
        options.withCsrf &&
        error instanceof ApiError &&
        error.status === 403 &&
        error.message === 'Invalid CSRF token'
      ) {
        csrfStorage.clear();

        return await sendRequest<T>(path, options, requestVersion);
      }

      throw error;
    }
  } catch (error) {
    // Ошибки входа, регистрации и ручного выхода
    // не считаем автоматическим истечением сессии
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      path !== '/auth/login' &&
      path !== '/auth/register' &&
      path !== '/auth/logout'
    ) {
      notifySessionExpired(requestVersion);
    }

    throw error;
  }
}
