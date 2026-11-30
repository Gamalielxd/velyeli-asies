export const environment = {
  production: false,
  supabaseUrl: 'https://knitflixizqzlerrctpn.supabase.co',
  supabaseAnonKey: 'sb_publishable_GfGg38EZwUX2-v4E8ITINQ_Ajtr1BgK',
  get isSupabaseConfigured(): boolean {
    return (
      !this.supabaseUrl.includes('placeholder') &&
      !this.supabaseAnonKey.startsWith('replace-')
    );
  },
};
