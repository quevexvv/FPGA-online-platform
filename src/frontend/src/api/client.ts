// Все запросы к бэкенду идут через /api
const API_BASE = '/api';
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

// Токен принадлежит одной сессии. После F5 получаем его заново из API.
let csrfToken: string | null = null;
type SessionOwner = { id: string; role: string };
let owner: SessionOwner | null = null;
let sessionVersion = 0;

// Версия локальной сессии для защиты от запоздавших ответов API.
export function getApiSessionVersion(): number {
  return sessionVersion;
}

const sessionExpiredListeners = new Set<() => void>();

// Обновляем состояние сессии при входе или выходе
export function setApiSession(user: SessionOwner | null, token: string | null = null) {
  sessionVersion += 1;
  owner = user;
  csrfToken = token;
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
  if (!owner || requestVersion !== sessionVersion) {
    return;
  }

  setApiSession(null);

  sessionExpiredListeners.forEach((listener) => listener());
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  withCsrf?: boolean;
  responseType?: 'json' | 'source';
  timeoutMs?: number;
  signal?: AbortSignal;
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

// Сначала фиксируем токен, затем сверяем владельца. Если cookie сменится
// после сверки, сервер отклонит токен предыдущей сессии.
async function getCsrfToken(requestVersion: number): Promise<string> {
  const expected = owner;
  if (!expected) throw new ApiError(401, 'Нет действующей сессии');
  const token =
    csrfToken ??
    (await sendRequest<{ csrf_token: string } | null>('/auth/csrf', {}, requestVersion))
      ?.csrf_token;
  if (typeof token !== 'string' || !token) throw new ApiConnectionError('invalid-response');
  const current = await sendRequest<SessionOwner>('/auth/me', {}, requestVersion);
  if (
    requestVersion !== sessionVersion ||
    current?.id !== expected.id ||
    current.role !== expected.role
  ) {
    throw new ApiError(401, 'Сессия изменилась');
  }
  csrfToken = token;
  return token;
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
  const cancel = () => controller.abort();
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener('abort', cancel, { once: true });

  const timeoutId = window.setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? REQUEST_TIMEOUT_MS,
  );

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

    // Исходник приходит как файл. Не сохраняем HTML страницы ошибки с HTTP 200.
    if (options.responseType === 'source') {
      const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (response.status !== 200 || type !== 'text/plain')
        throw new ApiConnectionError('invalid-response');
      const file = await response.blob();
      if (!file.size) throw new ApiConnectionError('invalid-response');
      return file as T;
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
    options.signal?.removeEventListener('abort', cancel);
  }
}

// Общий способ обращения к API
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const requestVersion = sessionVersion;

  try {
    const result = await sendRequest<T>(path, options, requestVersion);
    if (requestVersion !== sessionVersion) throw new ApiError(401, 'Сессия изменилась');
    return result;
  } catch (error) {
    if (requestVersion === sessionVersion && error instanceof ApiError) {
      // Не повторяем запись под новой cookie. Новый запрос потребует явного действия.
      if (options.withCsrf && error.status === 403 && error.message === 'Invalid CSRF token') {
        csrfToken = null;
        notifySessionExpired(requestVersion);
      }
      if (error.status === 401 && path !== '/auth/login' && path !== '/auth/register') {
        notifySessionExpired(requestVersion);
      }
    }
    throw error;
  }
}
