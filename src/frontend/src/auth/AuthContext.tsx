import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { getCurrentUser, login, logout, updateStudyGroup } from '@/api/auth';
import {
  ApiConnectionError,
  ApiError,
  getApiSessionVersion,
  setApiSessionActive,
  subscribeToSessionExpired,
} from '@/api/client';
import { User } from '@/types';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  sessionExpired: boolean;
  startupError: string | null;
  retrySession: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateGroup: (group: string | null) => Promise<User>;
  refreshProfile: () => Promise<User>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const isSigningOut = useRef(false);
  const expiredDuringSignOut = useRef(false);
  const pendingProfileVersion = useRef<number | null>(null);

  // Подписка существует независимо от повторных проверок сессии.
  useEffect(
    () =>
      subscribeToSessionExpired(() => {
        // Не открываем форму входа, пока старый запрос выхода ещё выполняется.
        if (isSigningOut.current) {
          expiredDuringSignOut.current = true;
          return;
        }
        setSessionExpired(true);
        setUser(null);
      }),
    [],
  );

  // Только 401 (getCurrentUser возвращает null) означает отсутствие сессии.
  // Остальные ошибки показываем отдельно и не подменяем формой входа.
  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((currentUser) => {
        if (!active) return;
        if (
          currentUser !== null &&
          (typeof currentUser?.id !== 'string' ||
            typeof currentUser.email !== 'string' ||
            typeof currentUser.full_name !== 'string')
        ) {
          throw new ApiConnectionError('invalid-response');
        }
        setApiSessionActive(currentUser !== null);
        setUser(currentUser);
        setStartupError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStartupError(
          error instanceof ApiConnectionError
            ? error.message
            : error instanceof ApiError && error.status >= 500
              ? 'Сервер временно не может проверить сессию'
              : 'Не удалось проверить сессию',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadCount]);

  const retrySession = () => {
    setStartupError(null);
    setIsLoading(true);
    setReloadCount((count) => count + 1);
  };

  const signIn = async (email: string, password: string) => {
    const currentUser = await login(email, password);
    setApiSessionActive(true);
    setSessionExpired(false);
    setUser(currentUser);
  };

  const signOut = async () => {
    if (isSigningOut.current) return;
    isSigningOut.current = true;
    expiredDuringSignOut.current = false;
    try {
      try {
        await logout();
      } catch (error) {
        // 401 подтверждает, что действующей сессии уже нет.
        if (!(error instanceof ApiError && error.status === 401) && !expiredDuringSignOut.current) {
          throw error;
        }
      }
      // При сетевом сбое не выдаём неподтверждённый выход за успешный.
      setApiSessionActive(false);
      setSessionExpired(false);
      setUser(null);
    } finally {
      isSigningOut.current = false;
      expiredDuringSignOut.current = false;
    }
  };

  // Обновляем профиль только по ответу сервера и только в той же сессии.
  const syncProfile = async (request: () => Promise<User | null>): Promise<User> => {
    if (!user || isSigningOut.current) {
      throw new Error('Нет действующей сессии для обновления профиля');
    }

    const version = getApiSessionVersion();
    if (pendingProfileVersion.current === version) {
      throw new Error('Запрос профиля уже выполняется');
    }

    pendingProfileVersion.current = version;
    try {
      const currentUser = await request();
      if (getApiSessionVersion() !== version) {
        throw new Error('Сессия изменилась во время запроса');
      }
      if (!currentUser) {
        throw new ApiError(401, 'Authentication required');
      }
      if (currentUser.id !== user.id) {
        throw new ApiConnectionError('invalid-response');
      }
      setUser(currentUser);
      return currentUser;
    } finally {
      if (pendingProfileVersion.current === version) {
        pendingProfileVersion.current = null;
      }
    }
  };

  const updateGroup = (group: string | null) => syncProfile(() => updateStudyGroup(group));

  // Читаем актуальный профиль, если результат сохранения неизвестен.
  const refreshProfile = () => syncProfile(getCurrentUser);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        sessionExpired,
        startupError,
        retrySession,
        signIn,
        signOut,
        updateGroup,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth нужно использовать внутри AuthProvider');
  return context;
};
