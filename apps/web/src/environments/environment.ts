import { GENERATED_ENV } from './environment.generated';

export const environment = {
  production: false,
  supabaseUrl: GENERATED_ENV.supabaseUrl,
  supabaseAnonKey: GENERATED_ENV.supabaseAnonKey,
  get isSupabaseConfigured(): boolean {
    return (
      !this.supabaseUrl.includes('placeholder') &&
      !this.supabaseAnonKey.startsWith('replace-')
    );
  },
};
