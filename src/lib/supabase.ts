import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/** True when the site was built with Supabase settings. Without them it runs read-only on starter data. */
// (plain http is accepted only for a local test database on this machine)
export const isConfigured = Boolean(url && key && (url.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url)));

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(url!, key!, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

/** The address GitHub sends people back to after signing in. Must be listed in Supabase → Auth → URL Configuration. */
export function redirectUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL;
}
