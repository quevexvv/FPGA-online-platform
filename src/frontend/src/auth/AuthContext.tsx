import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { getCurrentUser, login, logout } from '@/api/auth';
import { ApiError, setApiSessionActive, subscribeToSessionExpired } from '@/api/client';
import { User } from '@/types';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  sessionExpired: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

// Контекст делает данные о входе доступными
// любому компоненту внутри AuthProvider
const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

  const isSigningOut = useRef(false);

  // Проверяем сессию при запуске приложения
  // и подписываемся на её истечение
  useEffect(() => {
    let active = true;

    const unsubscribe = subscribeToSessionExpired(() => {
      if (isSigningOut.current) return;

      setSessionExpired(true);
      setUser(null);
    });

    getCurrentUser()
      .then((currentUser) => {
        if (!active) return;

        setApiSessionActive(currentUser !== null);
        setUser(currentUser);
      })
      .catch(() => {
        if (!active) return;

        setApiSessionActive(false);
        setUser(null);
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const currentUser = await login(email, password);

    setApiSessionActive(true);
    setSessionExpired(false);
    setUser(currentUser);
  };

  const signOut = async () => {
    if (isSigningOut.current) return;

    isSigningOut.current = true;

    try {
      await logout();
    } catch (error) {
      // Если сессия уже истекла, выход всё равно возможен
      if (!(error instanceof ApiError && error.status === 401)) {
        throw error;
      }
    } finally {
      setApiSessionActive(false);
      setSessionExpired(false);
      setUser(null);
      isSigningOut.current = false;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        sessionExpired,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// Хук для доступа к состоянию авторизации
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth нужно использовать внутри AuthProvider');
  }

  return context;
};
