export const environment = {
  production: false,
  supabaseUrl: 'https://knitflixizqzlerrctpn.supabase.co',
  supabaseAnonKey: 'replace-with-your-supabase-anon-key',
  get isSupabaseConfigured(): boolean {
    return (
      !this.supabaseUrl.includes('placeholder') &&
      !this.supabaseAnonKey.startsWith('replace-')
    );
  },
};
