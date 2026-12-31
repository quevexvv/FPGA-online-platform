import { ApiError, apiRequest, ApiConnectionError } from './client';

// Эти два запроса нужны только на экране сбоя. Проверка не блокирует повторный вход.
export async function getHealth() {
  const health = await apiRequest<{ status: 'ok' }>('/health', { timeoutMs: 5000 });
  if (health?.status !== 'ok') throw new ApiConnectionError('invalid-response');
  return health;
}

export async function getDatabaseHealth() {
  const health = await apiRequest<{ status: 'ok'; database: 'connected' }>('/health/db', {
    timeoutMs: 5000,
  });
  if (health?.status !== 'ok' || health.database !== 'connected')
    throw new ApiConnectionError('invalid-response');
  return health;
}

export async function diagnoseServer(): Promise<string> {
  const [api, db] = await Promise.allSettled([getHealth(), getDatabaseHealth()]);
  if (db.status === 'fulfilled')
    return 'Сервер отвечает, база данных доступна. Повторите проверку сессии.';
  if (
    db.reason instanceof ApiError &&
    db.reason.status === 503 &&
    db.reason.message === 'Database unavailable'
  ) {
    return 'Сервер отвечает, но база данных временно недоступна. Попробуйте позже.';
  }
  if (api.status === 'fulfilled')
    return 'Сервер отвечает. Не удалось проверить связь с базой данных.';
  return 'Не удалось проверить доступность сервера. Проверьте подключение и повторите попытку.';
}
