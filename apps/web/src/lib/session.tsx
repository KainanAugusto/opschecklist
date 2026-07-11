'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const TOKEN_KEY = 'opsck_at';

interface SessionValue {
  /** Access token, ou null se deslogado. */
  token: string | null;
  /** false até hidratar do localStorage (evita redirect prematuro). */
  ready: boolean;
  setToken: (token: string | null) => void;
  logout: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

/**
 * Sessão do cliente. No scaffold guardamos o access token no localStorage;
 * migrar para memória + hidratação via refresh cookie é hardening (NFR-05).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setTokenState(localStorage.getItem(TOKEN_KEY));
    setReady(true);
  }, []);

  const setToken = useCallback((next: string | null) => {
    setTokenState(next);
    if (next) localStorage.setItem(TOKEN_KEY, next);
    else localStorage.removeItem(TOKEN_KEY);
  }, []);

  const logout = useCallback(() => setToken(null), [setToken]);

  return (
    <SessionContext.Provider value={{ token, ready, setToken, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession deve ser usado dentro de SessionProvider');
  return value;
}
