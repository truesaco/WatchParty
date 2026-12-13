// The one browser Supabase client. Publishable key only; RLS protects the data (doc 05 §4).
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error(
    'WatchParty: VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY must be set at build time (see .env.example).',
  );
}

export const supabase = createClient(url, key, {
  auth: {
    flowType: 'pkce', // Google returns to /auth/callback with ?code= (doc 08)
    persistSession: true,
    autoRefreshToken: true,
    // /auth/callback exchanges the code explicitly (auth.ts), and /auth/reset must not touch
    // its token_hash on load (doc 08 §4.4), so no automatic URL handling.
    detectSessionInUrl: false,
  },
});
