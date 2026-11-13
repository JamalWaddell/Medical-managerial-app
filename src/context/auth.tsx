import { AppState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { api, setAuthToken, setUnauthorizedHandler, type SignUpInput, type User } from '@/lib/api';
import { clearToken, getStoredToken, storeToken } from '@/lib/token-storage';

type AuthContextValue = {
  user: User | null;
  /** True until the saved session (if any) has been checked. */
  loading: boolean;
  signIn: (emailAddress: string, password: string) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<void>;
  refreshUser: () => Promise<User>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const signOut = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    await clearToken();
  }, []);

  const refreshUser = useCallback(async () => {
    const { user: currentUser } = await api.me();
    setUser(currentUser);
    return currentUser;
  }, []);

  // Restore a saved session on launch.
  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      const token = await getStoredToken();
      if (token) {
        setAuthToken(token);
        try {
          setUser((await api.me()).user);
        } catch {
          // The 401 handler already cleared a bad token; a network error just leaves the user at login.
        }
      }
      setLoading(false);
    })();
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  // Roles are changed by administrators in the database, so re-read the account when the app returns to the foreground.
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshUser().catch(() => {});
    });
    return () => sub.remove();
  }, [signedIn, refreshUser]);

  const startSession = useCallback(async (token: string, nextUser: User) => {
    setAuthToken(token);
    await storeToken(token);
    setUser(nextUser);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      signIn: async (emailAddress, password) => {
        const { token, user: u } = await api.login(emailAddress, password);
        await startSession(token, u);
      },
      signUp: async (input) => {
        const { token, user: u } = await api.signUp(input);
        await startSession(token, u);
      },
      refreshUser,
      signOut,
    }),
    [user, loading, refreshUser, signOut, startSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
