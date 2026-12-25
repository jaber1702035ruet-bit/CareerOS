"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiOfflineError, careerOsApi } from "@/lib/api";
import { getPublicConfig } from "@/lib/config";
import {
  signInWithOwnerGoogle,
  signOutOwner,
  subscribeOwnerAuth,
} from "@/lib/firebase";
import type {
  AuthSessionState,
  HealthResponse,
  QuotaStatus,
  SettingsModel,
} from "@/types/careeros";

interface AppContextValue {
  auth: AuthSessionState;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  health: HealthResponse | null;
  settings: SettingsModel | null;
  quotaStatus: QuotaStatus | null;
  backendOffline: boolean;
  offlineMessage: string | null;
  refreshGlobals: () => Promise<void>;
  setQuotaSnapshot: (next: QuotaStatus) => void;
  setSettingsSnapshot: (next: SettingsModel) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const initialMode = getPublicConfig().authMode;
  const [auth, setAuth] = useState<AuthSessionState>({
    mode: initialMode,
    loading: initialMode === "firebase",
    email: initialMode === "local" ? getPublicConfig().allowedOwnerEmail : null,
    displayName: initialMode === "local" ? "Local Workspace" : null,
    authorized: initialMode === "local",
    error: null,
  });

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [settings, setSettings] = useState<SettingsModel | null>(null);
  const [quotaStatus, setQuotaStatus] = useState<QuotaStatus | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeOwnerAuth((nextState) => {
      setAuth(nextState);
    });
    return unsubscribe;
  }, []);

  const refreshGlobals = useCallback(async () => {
    if (!auth.authorized) {
      return;
    }
    try {
      const [h, s, q] = await Promise.all([
        careerOsApi.getHealth(),
        careerOsApi.getSettings(),
        careerOsApi.getQuotaStatus(),
      ]);
      setHealth(h);
      setSettings(s);
      setQuotaStatus(q);
      setBackendOffline(false);
      setOfflineMessage(null);
    } catch (err) {
      if (err instanceof ApiOfflineError) {
        setBackendOffline(true);
        setOfflineMessage(err.message);
      } else if (err instanceof Error) {
        setOfflineMessage(err.message);
      }
    }
  }, [auth.authorized]);

  useEffect(() => {
    if (!auth.authorized) {
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const [h, s, q] = await Promise.all([
          careerOsApi.getHealth(),
          careerOsApi.getSettings(),
          careerOsApi.getQuotaStatus(),
        ]);
        if (cancelled) return;
        setHealth(h);
        setSettings(s);
        setQuotaStatus(q);
        setBackendOffline(false);
        setOfflineMessage(null);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiOfflineError) {
          setBackendOffline(true);
          setOfflineMessage(err.message);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [auth.authorized]);

  const signIn = useCallback(async () => {
    const res = await signInWithOwnerGoogle();
    if (!res.ok && res.error) {
      setAuth((prev) => ({ ...prev, error: res.error ?? null }));
    }
  }, []);

  const signOut = useCallback(async () => {
    await signOutOwner();
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      auth,
      signIn,
      signOut,
      health,
      settings,
      quotaStatus,
      backendOffline,
      offlineMessage,
      refreshGlobals,
      setQuotaSnapshot: setQuotaStatus,
      setSettingsSnapshot: setSettings,
    }),
    [
      auth,
      signIn,
      signOut,
      health,
      settings,
      quotaStatus,
      backendOffline,
      offlineMessage,
      refreshGlobals,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useAppContext must be used inside AppProvider");
  }
  return ctx;
}
