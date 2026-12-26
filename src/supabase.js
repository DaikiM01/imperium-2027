let createClient;
try {
  ({ createClient } = await import('@supabase/supabase-js'));
} catch {
  // The app presents a setup state rather than falling back to shared local storage.
}

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabaseConfigured = Boolean(url && key && createClient);
export const supabase = supabaseConfigured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
