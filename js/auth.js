// Sign in, create account, forgot password.
import { getClient, DEMO } from './supabase.js?v=20261226212619';
import { esc } from './ui.js?v=20261226212619';

let el;
const GOOGLE_ICON = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

export function showAuth(mode = 'signin', message = '') {
  el = document.getElementById('auth');
  el.hidden = false;
  const titles = { signin: 'Sign in', signup: 'Create your account', forgot: 'Reset your password', newpass: 'Choose a new password' };
  el.innerHTML = `
    <div class="card">
      <div class="band">
        <div class="ttl">Habit tracker</div>
        <div class="preview-strip" aria-hidden="true"><span>x</span><span>x</span><span></span><span>x</span><span>x</span><span>x</span><span></span></div>
      </div>
      <form id="authf" novalidate>
        <h1 style="font:800 24px var(--hf);margin:0">${titles[mode]}</h1>
        ${mode === 'signin' || mode === 'signup' ? `<button type="button" class="btn google" id="google">${GOOGLE_ICON} Continue with Google</button><div class="or"><span>or with email</span></div>` : ''}
        ${mode !== 'newpass' ? `<label>Email<input type="email" id="email" autocomplete="email" required></label>` : ''}
        ${mode === 'signin' || mode === 'signup' || mode === 'newpass' ? `<label>${mode === 'newpass' ? 'New password' : 'Password'}<input type="password" id="pass" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" minlength="6" required></label>` : ''}
        <button class="btn primary" type="submit">${{ signin: 'Sign in', signup: 'Create account', forgot: 'Send reset link', newpass: 'Save password' }[mode]}</button>
        <p class="msg" id="amsg" role="alert">${esc(message)}</p>
        ${mode === 'signin' ? `<button class="switch" type="button" data-go="signup">New here? Create an account</button><button class="switch" type="button" data-go="forgot">Forgot password?</button>` : ''}
        ${mode === 'signup' || mode === 'forgot' ? `<button class="switch" type="button" data-go="signin">Back to sign in</button>` : ''}
      </form>
    </div>`;

  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => showAuth(b.dataset.go));
  const g = el.querySelector('#google');
  if (g) g.onclick = async () => {
    g.disabled = true;
    const sb = await getClient();
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
    if (error) {
      g.disabled = false;
      const msg = el.querySelector('#amsg');
      msg.textContent = /not enabled|unsupported provider/i.test(error.message) ? "Google sign-in isn't switched on yet. Use email for now." : error.message;
      msg.classList.add('err');
    }
    // on success the browser goes to Google and comes back signed in
  };
  el.querySelector('#authf').onsubmit = async e => {
    e.preventDefault();
    const msg = el.querySelector('#amsg');
    const email = el.querySelector('#email')?.value.trim();
    const pass = el.querySelector('#pass')?.value;
    const btn = el.querySelector('button[type=submit]');
    if (mode !== 'newpass' && !/^\S+@\S+\.\S+$/.test(email)) return say('Please enter a valid email.', true);
    if ((mode === 'signin' || mode === 'signup' || mode === 'newpass') && (!pass || pass.length < 6)) return say('Password needs at least 6 characters.', true);
    btn.disabled = true;
    const sb = await getClient();
    const back = location.origin + location.pathname;
    let res;
    if (mode === 'signin') res = await sb.auth.signInWithPassword({ email, password: pass });
    if (mode === 'signup') res = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: back } });
    if (mode === 'forgot') res = await sb.auth.resetPasswordForEmail(email, { redirectTo: back });
    if (mode === 'newpass') res = await sb.auth.updateUser({ password: pass });
    btn.disabled = false;
    if (res.error) return say(friendly(res.error.message), true);
    if (mode === 'signup' && !res.data.session) return showAuth('signin', 'Almost there: open the confirmation email we just sent, then sign in here.');
    if (mode === 'forgot') return say('Check your email for a link to set a new password.');
    // signin / newpass: app.js reacts to the auth change and opens the tracker
    function say(t, bad) { msg.textContent = t; msg.classList.toggle('err', !!bad); }
  };
  el.querySelector('input')?.focus();
}

export function hideAuth() {
  const a = document.getElementById('auth');
  a.hidden = true;
  a.innerHTML = '';
}

function friendly(m) {
  if (/invalid login/i.test(m)) return 'Wrong email or password.';
  if (/not confirmed/i.test(m)) return 'Please confirm your email first (check your inbox).';
  if (/already registered/i.test(m)) return 'That email already has an account. Try signing in.';
  if (/rate limit/i.test(m)) return 'Too many emails sent just now. Please wait a few minutes and try again.';
  return m;
}

export async function signOut() {
  if (DEMO) return;
  const sb = await getClient();
  await sb.auth.signOut();
}
