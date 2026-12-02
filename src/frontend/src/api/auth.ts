import { User } from '@/types';
import { ApiConnectionError, ApiError, apiRequest, csrfStorage } from './client';

function isUser(value: unknown): value is User {
  if (typeof value !== 'object' || value === null) return false;
  const user = value as Partial<User>;
  return (
    typeof user.id === 'string' &&
    typeof user.email === 'string' &&
    typeof user.full_name === 'string' &&
    (user.group === null || typeof user.group === 'string') &&
    (user.role === 'student' || user.role === 'teacher') &&
    typeof user.is_active === 'boolean' &&
    typeof user.created_at === 'string'
  );
}
function requireUser(value: unknown): User {
  if (!isUser(value)) throw new ApiConnectionError('invalid-response');
  return value;
}

interface RegistrationRequest {
  email: string;
  full_name: string;
  group: string | null;
  password: string;
}
export async function register(data: RegistrationRequest): Promise<User> {
  return requireUser(await apiRequest<unknown>('/auth/register', { method: 'POST', body: data }));
}

interface LoginResult {
  user: User;
  csrf_token: string;
}

// Вход: сервер ставит cookie сессии, а CSRF-токен присылает в ответе
export async function login(email: string, password: string): Promise<User> {
  const result = await apiRequest<LoginResult>('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (!result || typeof result.csrf_token !== 'string' || !result.csrf_token)
    throw new ApiConnectionError('invalid-response');
  const user = requireUser(result.user);
  csrfStorage.set(result.csrf_token);
  return user;
}

// Текущий пользователь по cookie сессии. null — если не вошёл или сессия истекла
export async function getCurrentUser(): Promise<User | null> {
  try {
    return requireUser(await apiRequest<unknown>('/auth/me'));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

// Изменение или удаление группы. Сервер возвращает актуальный профиль.
export async function updateStudyGroup(group: string | null): Promise<User> {
  return requireUser(
    await apiRequest<unknown>('/auth/me', {
      method: 'PATCH',
      body: { group },
      withCsrf: true,
    }),
  );
}

// Выход. CSRF-токен apiRequest подставит сам, даже в новой вкладке
export async function logout(): Promise<void> {
  try {
    await apiRequest<void>('/auth/logout', { method: 'POST', withCsrf: true });
  } finally {
    csrfStorage.clear();
  }
}
