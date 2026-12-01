import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session as SupabaseSession } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { OfflineCacheService } from './offline-cache.service';
import { SupabaseService } from './supabase.service';

interface CachedWebAuth {
  email: string;
  verifiedAt: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly cache = inject(OfflineCacheService);
  private access: boolean | null = null;
  private explicitSignOut = false;

  readonly session = signal<SupabaseSession | null>(null);
  readonly offlineEmail = signal<string | null>(
    this.cache.get<CachedWebAuth>('auth')?.email ?? null,
  );
  readonly isAuthenticated = computed(
    () => Boolean(this.session()) || Boolean(this.offlineEmail()),
  );
  readonly userEmail = computed(
    () => this.session()?.user.email ?? this.offlineEmail() ?? '',
  );
  readonly configured = environment.isSupabaseConfigured;
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.init();
  }

  private async init(): Promise<void> {
    try {
      const { data } = await this.supabase.auth.getSession();
      this.session.set(data.session ?? null);
    } catch {
      // Si estamos offline y falla el refresh del token, conservamos offlineEmail.
    }

    this.supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        this.session.set(session);
        return;
      }
      if (event === 'SIGNED_OUT' && this.explicitSignOut) {
        this.explicitSignOut = false;
        this.session.set(null);
        this.offlineEmail.set(null);
        this.cache.remove('auth');
        this.access = null;
        return;
      }
      if (!this.offlineEmail()) {
        this.session.set(null);
        this.access = null;
      }
    });
  }

  async signInWithGoogle(): Promise<void> {
    if (!this.configured) {
      throw new Error(
        'Configura Supabase en src/environments/environment.ts antes de iniciar sesión.',
      );
    }
    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
  }

  async signOut(): Promise<void> {
    this.explicitSignOut = true;
    this.offlineEmail.set(null);
    this.cache.remove('auth');
    try {
      await this.supabase.auth.signOut();
    } catch {
      // Permite cerrar sesión aunque no haya red.
    }
    this.session.set(null);
    this.access = null;
  }

  async verifyAccess(force = false): Promise<boolean> {
    if (this.access !== null && !force) return this.access;
    await this.ready;
    if (!this.isAuthenticated()) return (this.access = false);

    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    const cachedAuth = this.cache.get<CachedWebAuth>('auth');

    if (isOffline && cachedAuth?.email) {
      this.access = true;
      return true;
    }

    try {
      const { data, error } = await this.supabase
        .from('allowed_users')
        .select('id')
        .limit(1);

      if (error) {
        if (cachedAuth?.email) {
          this.access = true;
          return true;
        }
        this.access = false;
        return false;
      }
      const allowed = (data?.length ?? 0) > 0;
      this.access = allowed;
      if (allowed) {
        const email = this.session()?.user.email ?? cachedAuth?.email ?? '';
        if (email) {
          this.offlineEmail.set(email);
          this.cache.set<CachedWebAuth>('auth', {
            email,
            verifiedAt: new Date().toISOString(),
          });
        }
      }
      return allowed;
    } catch {
      if (cachedAuth?.email) {
        this.access = true;
        return true;
      }
      this.access = false;
      return false;
    }
  }

  async exchangeCode(code: string): Promise<void> {
    const { data, error } = await this.supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    this.session.set(data.session ?? null);
  }

  async accessToken(): Promise<string | null> {
    await this.ready;
    const current = this.session();
    if (current?.access_token) return current.access_token;
    try {
      const { data } = await this.supabase.auth.getSession();
      return data.session?.access_token ?? null;
    } catch {
      return null;
    }
  }
}
