import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session as SupabaseSession } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService).client;
  private access: boolean | null = null;

  readonly session = signal<SupabaseSession | null>(null);
  readonly userEmail = computed(() => this.session()?.user.email ?? '');
  readonly configured = environment.isSupabaseConfigured;
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.init();
  }

  private async init(): Promise<void> {
    const { data } = await this.supabase.auth.getSession();
    this.session.set(data.session ?? null);

    this.supabase.auth.onAuthStateChange((_event, session) => {
      this.session.set(session);
      if (!session) this.access = null;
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
    await this.supabase.auth.signOut();
    this.session.set(null);
    this.access = null;
  }

  async verifyAccess(force = false): Promise<boolean> {
    if (this.access !== null && !force) return this.access;
    await this.ready;
    if (!this.session()) return (this.access = false);

    const { data, error } = await this.supabase
      .from('allowed_users')
      .select('id')
      .limit(1);

    if (error) {
      this.access = false;
      return false;
    }
    this.access = (data?.length ?? 0) > 0;
    return this.access;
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
    const { data } = await this.supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }
}
