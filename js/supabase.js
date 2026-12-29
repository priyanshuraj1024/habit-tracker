// Creates the Supabase client (only when config.js has a project URL and key).
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=20261230020053';

export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
const TOKEN_KEY = DEMO ? '' : `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

/** A phone that slept mid-request can leave it hanging forever: give up after 20 seconds so the app can try again. */
function patient(url, options = {}) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
  options.signal?.addEventListener('abort', () => stop.abort());
  return fetch(url, { ...options, signal: stop.signal }).then(async r => { // the timer also covers reading the answer
    const body = [101, 204, 205, 304].includes(r.status) ? null : await r.arrayBuffer();
    return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers });
  }).finally(() => clearTimeout(timer));
}

let client = null;
export function getClient() {
  if (DEMO) return Promise.resolve(null);
  return client ||= import('./vendor/supabase.js?v=20261230020053').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,     // stay signed in on this device
      autoRefreshToken: true,   // quietly renew the session in the background
      detectSessionInUrl: true, // finish sign-in when coming back from an email link
    },
    global: { fetch: patient },
    db: { retry: false },      // the outbox and sync() do their own retrying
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
