// Creates the Supabase client (only when config.js has a project URL and key).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=20261230011014';

export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
const TOKEN_KEY = DEMO ? '' : `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

let client = null;
export function getClient() {
  if (DEMO) return Promise.resolve(null);
  return client ||= import('./vendor/supabase.js?v=20261230011014').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,     // stay signed in on this device
      autoRefreshToken: true,   // quietly renew the session in the background
      detectSessionInUrl: true, // finish sign-in when coming back from an email link
    },
  })).catch(e => { client = null; throw e; });
}

/** Who is signed in on this device, read straight from storage so the card can show instantly, even offline. */
export function storedUser() {
  if (DEMO) return null;
  try {
    const s = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'), u = s?.user;
    return u?.id && s.refresh_token ? { id: u.id, email: u.email } : null;
  } catch { return null; }
}

/**
 * The client, but only while this person really is signed in. Without a sign-in the cloud answers
 * "nothing here" instead of an error, which must never be mistaken for an empty account.
 */
export async function clientFor(userId) {
  const sb = await getClient();
  const { data } = await sb.auth.getSession();
  if (data?.session?.user?.id !== userId) throw new Error('not signed in');
  return sb;
}
export const stillSignedIn = userId => storedUser()?.id === userId;

/** Is a sign-in provider such as Google switched on for this project? */
export async function providerOn(name) {
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } });
    return !!(await r.json()).external?.[name];
  } catch { return false; }
}
