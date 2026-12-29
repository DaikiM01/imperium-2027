let createClient;
try {
  ({ createClient } = await import('@supabase/supabase-js'));
} catch {
  // The app presents a setup state rather than falling back to shared local storage.
}

// Keep this access statically analyzable so Vite embeds the public client
// configuration in both the dev server and production preview. The fallback
// also keeps non-Vite test imports safe when import.meta.env is absent.
const env = import.meta.env ?? {};
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabaseConfigured = Boolean(url && key && createClient);
export const supabase = supabaseConfigured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
