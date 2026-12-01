import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session as AuthSession } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as Network from 'expo-network';
import * as SystemUI from 'expo-system-ui';
import * as WebBrowser from 'expo-web-browser';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';
import {
  clearOfflineAuth,
  completeLocalSessionDetails,
  createManualLocalSession,
  getActiveLocalSession,
  getLastSyncedAt,
  initDb,
  loadCache,
  loadOfflineAuth,
  saveOfflineAuth,
  softDeleteLocalSession,
  stopActiveLocalSession,
} from './db';
import { getErrorMessage } from './errors';
import {
  cancelTimerNotification,
  isExpoGo,
  showTimerNotification,
  subscribeForegroundNotificationStop,
} from './notifications';
import { isSupabaseConfigured, supabase } from './supabase';
import { hasInternetConnection, syncAll, withTimeout } from './sync';
import { resolveActiveTheme } from './theme';
import { uploadAssetToDrive, type PickedMediaAsset } from './media';
import type { ConfirmOptions, PendingConfirm } from '../components/ConfirmModal';
import type { ToastKind, ToastNotice } from '../components/TopToast';
import { updateTimerWidget } from '../widgets/VelyeliWidget';
import {
  AllowedUser,
  AppSettings,
  CacheSnapshot,
  Category,
  DEFAULT_THEME,
  ImportantDate,
  MonthlyThemeLink,
  OfflineAuth,
  Theme,
} from './types';

async function readStoredSupabaseAuthFallback(): Promise<OfflineAuth | null> {
  if (Platform.OS === 'web' && typeof window === 'undefined') return null;
  try {
    const keys = await AsyncStorage.getAllKeys();
    const authKey = keys.find(
      (k) => k.startsWith('sb-') && k.endsWith('-auth-token'),
    );
    if (!authKey) return null;
    const raw = await AsyncStorage.getItem(authKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      user?: { id?: string; email?: string };
    };
    if (parsed?.user?.id && parsed?.user?.email) {
      return {
        userId: parsed.user.id,
        email: parsed.user.email.toLowerCase(),
        savedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Ignora errores de lectura de almacenamiento local.
  }
  return null;
}

type SettingsPatch = Partial<
  Pick<
    AppSettings,
    | 'first_met_date'
    | 'relationship_start_date'
    | 'onboarding_completed'
    | 'theme_mode'
    | 'active_theme_id'
  >
>;

interface OnboardingPayload {
  users: Array<{
    id: string;
    display_name: string;
    birth_date: string | null;
  }>;
  first_met_date: string;
  relationship_start_date: string;
}

interface AppContextValue {
  ready: boolean;
  loading: boolean;
  session: AuthSession | null;
  isAuthenticated: boolean;
  offlineMode: boolean;
  allowed: boolean | null;
  configured: boolean;
  settings: AppSettings | null;
  users: AllowedUser[];
  categories: Category[];
  themes: Theme[];
  monthly: MonthlyThemeLink[];
  importantDates: ImportantDate[];
  theme: Theme;
  currentUser: AllowedUser | null;
  partner: AllowedUser | null;
  syncing: boolean;
  syncError: string | null;
  lastSyncedAt: string | null;
  accessToken: string;
  toast: ToastNotice | null;
  showToast: (kind: ToastKind, title: string, message?: string) => void;
  dismissToast: () => void;
  confirmRequest: PendingConfirm | null;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  respondConfirm: (accepted: boolean) => void;
  timerTick: number;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: (opts?: { notify?: boolean; silent?: boolean }) => Promise<void>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<void>;
  updateSettings: (patch: SettingsPatch) => Promise<void>;
  updateUser: (id: string, patch: Partial<AllowedUser>) => Promise<void>;
  uploadUserAvatar: (userId: string, asset: PickedMediaAsset) => Promise<void>;
  createTheme: (input: {
    name: string;
    primary_color: string;
    secondary_color: string;
    accent_color: string;
    background_color: string;
    surface_color: string;
  }) => Promise<Theme>;
  deleteTheme: (id: string) => Promise<void>;
  assignMonthlyTheme: (monthNumber: number, themeId: string) => Promise<void>;
  createManualSession: (input: {
    category_id: string | null;
    title: string | null;
    notes: string | null;
    had_intimacy: boolean;
    started_at: string;
    ended_at: string;
  }) => Promise<string>;
  saveSessionDetails: (
    id: string,
    patch: {
      category_id: string | null;
      title: string | null;
      notes: string | null;
      had_intimacy: boolean;
      started_at?: string;
      ended_at: string;
    },
  ) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  saveCategory: (input: {
    id?: string;
    name: string;
    color_hex: string;
    icon_name: string;
    sort_order?: number;
  }) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [offlineAuth, setOfflineAuth] = useState<OfflineAuth | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [users, setUsers] = useState<AllowedUser[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [monthly, setMonthly] = useState<MonthlyThemeLink[]>([]);
  const [importantDates, setImportantDates] = useState<ImportantDate[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<PendingConfirm | null>(null);
  const confirmRef = useRef<PendingConfirm | null>(null);
  const [timerTick, setTimerTick] = useState(0);
  const hydratedFor = useRef<string | null>(null);
  const explicitSignOutRef = useRef(false);
  const offlineAuthRef = useRef<OfflineAuth | null>(null);

  useEffect(() => {
    offlineAuthRef.current = offlineAuth;
  }, [offlineAuth]);

  const showToast = useCallback(
    (kind: ToastKind, title: string, message?: string) => {
      setToast({ id: Date.now() + Math.random(), kind, title, message });
    },
    [],
  );

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    if (confirmRef.current) {
      confirmRef.current.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      const next: PendingConfirm = {
        confirmLabel: 'Sí, eliminar',
        cancelLabel: 'Cancelar',
        tone: 'danger',
        ...options,
        resolve,
      };
      confirmRef.current = next;
      setConfirmRequest(next);
    });
  }, []);

  const respondConfirm = useCallback((accepted: boolean) => {
    const active = confirmRef.current;
    confirmRef.current = null;
    setConfirmRequest(null);
    active?.resolve(accepted);
  }, []);

  const applySnapshot = useCallback((snapshot: CacheSnapshot) => {
    setSettings(snapshot.settings);
    setUsers(snapshot.users);
    setCategories(snapshot.categories);
    setThemes(snapshot.themes);
    setMonthly(snapshot.monthly);
    setImportantDates(snapshot.importantDates);
  }, []);

  const refreshCache = useCallback(async () => {
    applySnapshot(await loadCache());
  }, [applySnapshot]);

  const syncNow = useCallback(
    async (opts?: { notify?: boolean; silent?: boolean }) => {
      setSyncing(true);
      setSyncError(null);
      try {
        const res = await syncAll();
        await refreshCache();
        setLastSyncedAt(res.at);
        setOfflineMode(false);
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          setSession(data.session);
        }
        if (opts?.notify) {
          showToast('success', 'Sincronizado', 'Todo está al día.');
        }
      } catch (error) {
        const msg = getErrorMessage(error);
        setSyncError(msg);
        setOfflineMode(true);
        if (!opts?.silent) {
          showToast(
            'warning',
            msg.toLowerCase().includes('conexión')
              ? 'Sin conexión'
              : 'Sin sincronizar',
            'Modo sin conexión activo. Tus cambios se guardan en el teléfono.',
          );
        }
      } finally {
        setSyncing(false);
      }
    },
    [refreshCache, showToast],
  );

  useEffect(() => {
    let mounted = true;

    void (async () => {
      await initDb();
      const [snapshot, savedOffline, savedSyncedAt, online] = await Promise.all([
        loadCache(),
        loadOfflineAuth(),
        getLastSyncedAt(),
        hasInternetConnection(),
      ]);
      if (!mounted) return;

      applySnapshot(snapshot);
      if (savedSyncedAt) setLastSyncedAt(savedSyncedAt);

      const fallbackOffline =
        savedOffline ?? (await readStoredSupabaseAuthFallback());
      if (!mounted) return;
      if (fallbackOffline) {
        setOfflineAuth(fallbackOffline);
        offlineAuthRef.current = fallbackOffline;
      }

      if (!isExpoGo) {
        try {
          const background =
            require('./background') as typeof import('./background');
          void background.registerBackgroundSync();
        } catch {
          // La tarea de fondo no está disponible en este entorno.
        }
      }

      // Si no hay internet y ya tenemos usuario autenticado + caché local,
      // entramos de inmediato en modo offline sin esperar a Supabase Auth.
      if (!online && fallbackOffline) {
        setOfflineMode(true);
        setReady(true);
        return;
      }

      try {
        const { data } = await withTimeout(
          supabase.auth.getSession(),
          6_000,
          'Sin conexión a internet',
        );
        if (!mounted) return;
        if (data.session) {
          setSession(data.session);
          setOfflineMode(false);
        } else if (fallbackOffline && !(await hasInternetConnection())) {
          setOfflineMode(true);
        } else if (fallbackOffline) {
          // El token pudo haber expirado sin internet real (WiFi sin salida).
          setOfflineMode(true);
        }
        setReady(true);
        if (!data.session && !fallbackOffline) setLoading(false);
      } catch {
        if (!mounted) return;
        if (fallbackOffline) {
          setOfflineMode(true);
        } else {
          setLoading(false);
        }
        setReady(true);
      }
    })();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (nextSession) {
          setSession(nextSession);
          setOfflineMode(false);
          return;
        }
        if (event === 'SIGNED_OUT' && explicitSignOutRef.current) {
          explicitSignOutRef.current = false;
          hydratedFor.current = null;
          setSession(null);
          setOfflineAuth(null);
          offlineAuthRef.current = null;
          setAllowed(null);
          setLoading(false);
          return;
        }
        // Si se pierde la sesión de red mientras estamos offline, conservamos
        // el acceso con el caché local en lugar de expulsar al login.
        if (!offlineAuthRef.current) {
          hydratedFor.current = null;
          setSession(null);
          setAllowed(null);
          setLoading(false);
        } else {
          setOfflineMode(true);
        }
      },
    );

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [applySnapshot]);

  const activeAuthId = session?.user.id ?? offlineAuth?.userId ?? null;
  const activeAuthEmail = (
    session?.user.email ??
    offlineAuth?.email ??
    ''
  ).toLowerCase();

  useEffect(() => {
    if (!ready) return;

    if (!activeAuthId || !activeAuthEmail) {
      setAllowed(null);
      setLoading(false);
      return;
    }

    if (hydratedFor.current === activeAuthId) return;
    hydratedFor.current = activeAuthId;

    void (async () => {
      setSyncError(null);

      const snapshot = await loadCache();
      let granted = snapshot.users.some(
        (user) => user.email.toLowerCase() === activeAuthEmail,
      );
      const hasReadyCache =
        granted && Boolean(snapshot.settings?.onboarding_completed);

      // Si ya tenemos caché completo, abrimos la app al instante sin pantalla de carga.
      if (hasReadyCache) {
        setAllowed(true);
        setLoading(false);
        const nextOffline: OfflineAuth = {
          userId: activeAuthId,
          email: activeAuthEmail,
          savedAt: new Date().toISOString(),
        };
        setOfflineAuth(nextOffline);
        offlineAuthRef.current = nextOffline;
        await saveOfflineAuth(activeAuthId, activeAuthEmail);
      } else {
        setLoading(true);
      }

      const online = await hasInternetConnection();
      if (!online) {
        setOfflineMode(true);
        setSyncError('Sin conexión a internet');
        if (!hasReadyCache) {
          // Si ya existía offlineAuth previo, permitir entrar al caché local.
          setAllowed(granted || Boolean(offlineAuthRef.current));
          setLoading(false);
        }
        showToast(
          'warning',
          'Sin conexión',
          'Usando tus datos guardados en el teléfono.',
        );
        return;
      }

      if (!granted && activeAuthEmail) {
        try {
          const { data, error } = await withTimeout(
            supabase
              .from('allowed_users')
              .select('id')
              .ilike('email', activeAuthEmail)
              .maybeSingle(),
            8_000,
          );
          if (error) throw error;
          granted = !!data;
        } catch (error) {
          setSyncError(getErrorMessage(error));
          if (offlineAuthRef.current) {
            setAllowed(true);
            setOfflineMode(true);
            setLoading(false);
            showToast(
              'warning',
              'Sin conexión',
              'Usando tus datos guardados en el teléfono.',
            );
            return;
          }
        }
      }

      setAllowed(granted);
      if (!granted) {
        await clearOfflineAuth();
        setOfflineAuth(null);
        offlineAuthRef.current = null;
        setLoading(false);
        return;
      }

      const persisted: OfflineAuth = {
        userId: activeAuthId,
        email: activeAuthEmail,
        savedAt: new Date().toISOString(),
      };
      setOfflineAuth(persisted);
      offlineAuthRef.current = persisted;
      await saveOfflineAuth(activeAuthId, activeAuthEmail);

      try {
        const res = await syncAll();
        await refreshCache();
        setLastSyncedAt(res.at);
        setOfflineMode(false);
        const { data } = await supabase.auth.getSession();
        if (data.session) setSession(data.session);
      } catch (error) {
        const msg = getErrorMessage(error);
        setSyncError(msg);
        setOfflineMode(true);
        showToast(
          'warning',
          msg.toLowerCase().includes('conexión')
            ? 'Sin conexión'
            : 'Sin conexión a la nube',
          'Usando tus datos guardados en el teléfono.',
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [ready, activeAuthId, activeAuthEmail, refreshCache, showToast]);

  // Al recuperar conexión o volver del segundo plano, refrescamos token y sincronizamos.
  useEffect(() => {
    if (!ready || !activeAuthId || allowed !== true) return;

    const netSub = Network.addNetworkStateListener((state) => {
      const online =
        state.isConnected !== false && state.isInternetReachable !== false;
      if (online) {
        void (async () => {
          try {
            const { data } = await supabase.auth.getSession();
            if (data.session) setSession(data.session);
          } catch {
            // Ignora si aún está estableciendo conexión.
          }
          await syncNow({ silent: true });
        })();
      } else {
        setOfflineMode(true);
      }
    });

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      void (async () => {
        if (!(await hasInternetConnection())) {
          setOfflineMode(true);
          return;
        }
        try {
          const { data } = await supabase.auth.getSession();
          if (data.session) setSession(data.session);
        } catch {
          // Ignora errores temporales.
        }
        await syncNow({ silent: true });
      })();
    });

    return () => {
      netSub.remove();
      appSub.remove();
    };
  }, [ready, activeAuthId, allowed, syncNow]);

  useEffect(() => {
    if (!ready || isExpoGo) return;

    return subscribeForegroundNotificationStop(() => {
      void (async () => {
        await stopActiveLocalSession();
        await cancelTimerNotification();
        await updateTimerWidget();
        setTimerTick((tick) => tick + 1);
        void syncNow();
      })();
    });
  }, [ready, syncNow]);

  useEffect(() => {
    if (!ready || !session || allowed !== true || !isSupabaseConfigured) return;

    const channel = supabase
      .channel('velyeli-mobile-sessions-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions' },
        () => {
          void (async () => {
            try {
              await syncAll();
              await refreshCache();
              const active = await getActiveLocalSession();
              if (active) {
                await showTimerNotification(active.started_at);
              } else {
                await cancelTimerNotification();
              }
              await updateTimerWidget();
              setTimerTick((tick) => tick + 1);
            } catch {
              // Ignora fallos temporales de red; el background sync reintentará.
            }
          })();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [ready, session, allowed, refreshCache]);

  const signIn = useCallback(async () => {
    const redirectTo = Linking.createURL('auth-callback');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    });

    if (error) throw error;
    if (!data.url) throw new Error('No se pudo iniciar el flujo de Google');

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') return;

    const parsed = new URL(result.url);
    const description =
      parsed.searchParams.get('error_description') ??
      new URLSearchParams(parsed.hash.replace(/^#/, '')).get(
        'error_description',
      );
    if (description) throw new Error(description);

    const code = parsed.searchParams.get('code');
    if (code) {
      const { error: exchangeError } =
        await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
      return;
    }

    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    const accessToken = hash.get('access_token');
    const refreshToken = hash.get('refresh_token');
    if (accessToken && refreshToken) {
      const { error: setError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (setError) throw setError;
    }
  }, []);

  const signOut = useCallback(async () => {
    explicitSignOutRef.current = true;
    await clearOfflineAuth();
    setOfflineAuth(null);
    offlineAuthRef.current = null;
    try {
      await supabase.auth.signOut();
    } catch {
      // Permite cerrar sesión incluso sin conexión.
    }
    hydratedFor.current = null;
    setAllowed(null);
    setSession(null);
    setOfflineMode(false);
  }, []);

  const completeOnboarding = useCallback(
    async (payload: OnboardingPayload) => {
      for (const user of payload.users) {
        const { error } = await supabase
          .from('allowed_users')
          .update({
            display_name: user.display_name.trim(),
            birth_date: user.birth_date,
          })
          .eq('id', user.id);
        if (error) throw error;
      }

      const { error: settingsError } = await supabase
        .from('app_settings')
        .update({
          first_met_date: payload.first_met_date,
          relationship_start_date: payload.relationship_start_date,
          onboarding_completed: true,
        })
        .eq('id', 1);
      if (settingsError) throw settingsError;

      const rows: Array<Record<string, unknown>> = [];
      payload.users.slice(0, 2).forEach((user, index) => {
        if (!user.birth_date) return;
        rows.push({
          system_key: `PARTNER_${index + 1}_BIRTHDAY`,
          title: `Cumpleaños de ${user.display_name.trim()}`,
          description: 'Cumpleaños registrado en el onboarding',
          date_type: 'ANNUAL_MILESTONE',
          event_date: user.birth_date,
          icon_name: 'cake',
          color_hex: '#FF8FA3',
        });
      });
      rows.push({
        system_key: 'FIRST_MET',
        title: 'El día que nos conocimos',
        description: 'Aniversario de cuando nos conocimos',
        date_type: 'ANNUAL_MILESTONE',
        event_date: payload.first_met_date,
        icon_name: 'sparkles',
        color_hex: '#4D96FF',
      });
      rows.push({
        system_key: 'ANNIVERSARY',
        title: 'Nuestro aniversario de novios',
        description: 'Aniversario de cuando nos hicimos novios',
        date_type: 'ANNUAL_MILESTONE',
        event_date: payload.relationship_start_date,
        icon_name: 'heart',
        color_hex: '#FF5C8A',
      });

      const { error: datesError } = await supabase
        .from('important_dates')
        .upsert(rows, { onConflict: 'system_key' });
      if (datesError) throw datesError;

      await syncNow();
    },
    [syncNow],
  );

  const syncSystemDates = useCallback(
    async (
      nextUsers: AllowedUser[],
      nextSettings: Pick<
        AppSettings,
        'first_met_date' | 'relationship_start_date'
      > | null,
    ) => {
      const rows: Array<Record<string, unknown>> = [];
      nextUsers.slice(0, 2).forEach((user, index) => {
        if (!user.birth_date) return;
        rows.push({
          system_key: `PARTNER_${index + 1}_BIRTHDAY`,
          title: `Cumpleaños de ${user.display_name.trim()}`,
          description: 'Cumpleaños registrado en el onboarding',
          date_type: 'ANNUAL_MILESTONE',
          event_date: user.birth_date,
          icon_name: 'cake',
          color_hex: '#FF8FA3',
        });
      });

      if (nextSettings?.first_met_date) {
        rows.push({
          system_key: 'FIRST_MET',
          title: 'El día que nos conocimos',
          description: 'Aniversario de cuando nos conocimos',
          date_type: 'ANNUAL_MILESTONE',
          event_date: nextSettings.first_met_date,
          icon_name: 'sparkles',
          color_hex: '#4D96FF',
        });
      }

      if (nextSettings?.relationship_start_date) {
        rows.push({
          system_key: 'ANNIVERSARY',
          title: 'Nuestro aniversario de novios',
          description: 'Aniversario de cuando nos hicimos novios',
          date_type: 'ANNUAL_MILESTONE',
          event_date: nextSettings.relationship_start_date,
          icon_name: 'heart',
          color_hex: '#FF5C8A',
        });
      }

      if (!rows.length) return;
      const { error } = await supabase
        .from('important_dates')
        .upsert(rows, { onConflict: 'system_key' });
      if (error) throw error;
    },
    [],
  );

  const updateSettings = useCallback(
    async (patch: SettingsPatch) => {
      const { data, error } = await supabase
        .from('app_settings')
        .update(patch)
        .eq('id', 1)
        .select()
        .single<AppSettings>();
      if (error) throw error;
      if (
        patch.first_met_date !== undefined ||
        patch.relationship_start_date !== undefined
      ) {
        await syncSystemDates(users, data);
      }
      await syncNow();
    },
    [syncNow, syncSystemDates, users],
  );

  const updateUser = useCallback(
    async (id: string, patch: Partial<AllowedUser>) => {
      const { data, error } = await supabase
        .from('allowed_users')
        .update(patch)
        .eq('id', id)
        .select()
        .single<AllowedUser>();
      if (error) throw error;
      const updatedUsers = users.map((u) => (u.id === id ? data : u));
      if (patch.display_name !== undefined || patch.birth_date !== undefined) {
        await syncSystemDates(updatedUsers, settings);
      }
      await syncNow();
    },
    [syncNow, syncSystemDates, users, settings],
  );

  const currentUser = useMemo(() => {
    const email = activeAuthEmail;
    return users.find((user) => user.email.toLowerCase() === email) ?? null;
  }, [activeAuthEmail, users]);

  const partner = useMemo(
    () => users.find((user) => user.id !== currentUser?.id) ?? null,
    [users, currentUser],
  );

  const createManualSession = useCallback(
    async (input: {
      category_id: string | null;
      title: string | null;
      notes: string | null;
      had_intimacy: boolean;
      started_at: string;
      ended_at: string;
    }) => {
      const created = await createManualLocalSession({
        ...input,
        created_by: currentUser?.id ?? null,
      });
      setTimerTick((tick) => tick + 1);
      void syncNow({ silent: true });
      return created.id;
    },
    [currentUser, syncNow],
  );

  const saveSessionDetails = useCallback(
    async (
      id: string,
      patch: {
        category_id: string | null;
        title: string | null;
        notes: string | null;
        had_intimacy: boolean;
        started_at?: string;
        ended_at: string;
      },
    ) => {
      await completeLocalSessionDetails(id, patch);
      setTimerTick((tick) => tick + 1);
      void syncNow({ silent: true });
    },
    [syncNow],
  );

  const deleteSession = useCallback(
    async (id: string) => {
      await softDeleteLocalSession(id);
      setTimerTick((tick) => tick + 1);
      void syncNow({ silent: true });
    },
    [syncNow],
  );

  const saveCategory = useCallback(
    async (input: {
      id?: string;
      name: string;
      color_hex: string;
      icon_name: string;
      sort_order?: number;
    }) => {
      if (input.id) {
        const { error } = await supabase
          .from('categories')
          .update({
            name: input.name,
            color_hex: input.color_hex,
            icon_name: input.icon_name,
            sort_order: input.sort_order ?? 0,
          })
          .eq('id', input.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('categories').insert({
          name: input.name,
          color_hex: input.color_hex,
          icon_name: input.icon_name,
          sort_order: input.sort_order ?? 0,
        });
        if (error) throw error;
      }
      await syncNow();
    },
    [syncNow],
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      const { error } = await supabase
        .from('categories')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      await syncNow();
    },
    [syncNow],
  );

  const uploadUserAvatar = useCallback(
    async (userId: string, asset: PickedMediaAsset) => {
      const uploaded = await uploadAssetToDrive(asset, `avatar-${userId}`);
      await updateUser(userId, { avatar_url: `drive:${uploaded.driveFileId}` });
    },
    [updateUser],
  );

  const createTheme = useCallback(
    async (input: {
      name: string;
      primary_color: string;
      secondary_color: string;
      accent_color: string;
      background_color: string;
      surface_color: string;
    }) => {
      const { data, error } = await supabase
        .from('themes')
        .insert({ ...input, is_custom: true })
        .select()
        .single<Theme>();
      if (error) throw error;
      await updateSettings({ theme_mode: 'MANUAL', active_theme_id: data.id });
      await updateTimerWidget();
      return data;
    },
    [updateSettings],
  );

  const deleteTheme = useCallback(
    async (id: string) => {
      const { error } = await supabase
        .from('themes')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      if (settings?.active_theme_id === id) {
        await updateSettings({ theme_mode: 'AUTO_MONTHLY', active_theme_id: null });
      } else {
        await syncNow();
      }
      await updateTimerWidget();
    },
    [settings, syncNow, updateSettings],
  );

  const assignMonthlyTheme = useCallback(
    async (monthNumber: number, themeId: string) => {
      const { error } = await supabase
        .from('monthly_themes')
        .update({ theme_id: themeId })
        .eq('month_number', monthNumber);
      if (error) throw error;
      await syncNow();
      await updateTimerWidget();
    },
    [syncNow],
  );

  const isAuthenticated = Boolean(session || offlineAuth);
  const accessToken = session?.access_token ?? '';

  const theme = useMemo(
    () => resolveActiveTheme(settings, themes, monthly, DEFAULT_THEME),
    [settings, themes, monthly],
  );

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.background_color).catch(
      () => undefined,
    );
  }, [theme.background_color]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      loading,
      session,
      isAuthenticated,
      offlineMode,
      allowed,
      configured: isSupabaseConfigured,
      settings,
      users,
      categories,
      themes,
      monthly,
      importantDates,
      theme,
      currentUser,
      partner,
      syncing,
      syncError,
      lastSyncedAt,
      accessToken,
      toast,
      showToast,
      dismissToast,
      confirmRequest,
      confirm,
      respondConfirm,
      timerTick,
      signIn,
      signOut,
      syncNow,
      completeOnboarding,
      updateSettings,
      updateUser,
      uploadUserAvatar,
      createTheme,
      deleteTheme,
      assignMonthlyTheme,
      createManualSession,
      saveSessionDetails,
      deleteSession,
      saveCategory,
      deleteCategory,
    }),
    [
      ready,
      loading,
      session,
      isAuthenticated,
      offlineMode,
      allowed,
      settings,
      users,
      categories,
      themes,
      monthly,
      importantDates,
      theme,
      currentUser,
      partner,
      syncing,
      syncError,
      lastSyncedAt,
      accessToken,
      toast,
      showToast,
      dismissToast,
      confirmRequest,
      confirm,
      respondConfirm,
      timerTick,
      signIn,
      signOut,
      syncNow,
      completeOnboarding,
      updateSettings,
      updateUser,
      uploadUserAvatar,
      createTheme,
      deleteTheme,
      assignMonthlyTheme,
      createManualSession,
      saveSessionDetails,
      deleteSession,
      saveCategory,
      deleteCategory,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp debe usarse dentro de AppProvider');
  }
  return context;
}
