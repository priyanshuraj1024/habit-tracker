// Creates the Supabase client (only when config.js has a project URL and key).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=20261226011511';

export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;

let client = null;

export async function getClient() {
  if (DEMO) return null;
  if (!client) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm');
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,     // stay signed in on this device
        autoRefreshToken: true,   // quietly renew the session in the background
        detectSessionInUrl: true, // finish sign-in when coming back from an email link
      },
    });
  }
  return client;
}
