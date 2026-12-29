// Sign in, create account, forgot password.
import { getClient, providerOn } from './supabase.js?v=20261230011014';
import { esc } from './ui.js?v=20261230011014';

const GOOGLE_ICON = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const X = '<svg viewBox="0 0 20 20"><path d="M4.5 4.5L15.5 15.5M15.5 4.5L4.5 15.5"/></svg>';
const TEXT = {
  signin: ['Welcome back', 'Sign in to pick up your card where you left it.', 'Sign in'],
  signup: ['Create your account', 'Free, private, and on every device you sign in to.', 'Create account'],
  forgot: ['Reset your password', "Enter your email and we'll send you a link.", 'Send reset link'],
  newpass: ['Choose a new password', 'At least 6 characters.', 'Save password'],
};
const back = () => location.origin + location.pathname;
let google = null; // is "Continue with Google" switched on? (asked once)

export function showAuth(mode = 'signin', message = '', bad = false, email = '') {
  const el = document.getElementById('auth'), [title, sub, action] = TEXT[mode], pass = mode !== 'forgot', social = mode === 'signin' || mode === 'signup';
  el.hidden = false;
  document.title = `${title} · Habit tracker`;
  el.innerHTML = `
    <div class="card">
      <div class="band">
        <div class="ttl">Habit tracker</div>
        <div class="strip" aria-hidden="true">${[1, 1, 0, 1, 1, 1, 1].map((v, i) => `<span style="--i:${i}">${v ? X : ''}</span>`).join('')}</div>
      </div>
      <form id="authf" novalidate>
        <div><h1>${title}</h1><p>${sub}</p></div>
        <p class="notice${bad ? ' err' : ''}" id="amsg" role="alert">${esc(message)}</p>
        <div id="social" ${social && google ? '' : 'hidden'}><button type="button" class="btn google" id="google">${GOOGLE_ICON} Continue with Google</button><div class="or"><span>or use your email</span></div></div>
        ${mode !== 'newpass' ? `<label>Email<input type="email" id="email" value="${esc(email)}" autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" required></label>` : ''}
        ${pass ? `<label>${mode === 'newpass' ? 'New password' : 'Password'}<span class="pw"><input type="password" id="pass" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" minlength="6" required><button type="button" id="eye" aria-pressed="false">Show</button></span></label>` : ''}
        <button class="btn primary" type="submit">${action}</button>
        ${mode === 'signin' ? `<div class="links"><button type="button" data-go="signup">Create an account</button><button type="button" data-go="forgot">Forgot password?</button></div>` : ''}
        ${mode === 'signup' || mode === 'forgot' ? `<div class="links"><button type="button" data-go="signin">Back to sign in</button></div>` : ''}
      </form>
    </div>`;

  const $ = s => el.querySelector(s), msg = $('#amsg');
  const say = (t, isBad) => { msg.textContent = t; msg.classList.toggle('err', !!isBad); };
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => showAuth(b.dataset.go, '', false, $('#email')?.value.trim()));
  if ($('#eye')) $('#eye').onclick = e => {
    const p = $('#pass'), show = p.type === 'password';
    p.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', show); p.focus();
  };
  // the Google button only appears once Google sign-in is really switched on in Supabase
  if (social && google === null) providerOn('google').then(on => { google = on; const s = document.getElementById('social'); if (s && on) s.hidden = false; });
  $('#google').onclick = async e => {
    e.currentTarget.disabled = true;
    const sb = await getClient();
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } });
    if (error) { $('#google').disabled = false; say(friendly(error.message), true); }
  };

  $('#authf').onsubmit = async e => {
    e.preventDefault();
    const mail = $('#email')?.value.trim(), pw = $('#pass')?.value, btn = $('button[type=submit]');
    if (mode !== 'newpass' && !/^\S+@\S+\.\S+$/.test(mail)) { say('Please enter a valid email address.', true); return $('#email').focus(); }
    if (pass && (!pw || pw.length < 6)) { say('Your password needs at least 6 characters.', true); return $('#pass').focus(); }
    say(''); btn.disabled = true; btn.textContent = 'One moment…';
    let res;
    try {
      const sb = await getClient();
      if (mode === 'signin') res = await sb.auth.signInWithPassword({ email: mail, password: pw });
      if (mode === 'signup') res = await sb.auth.signUp({ email: mail, password: pw, options: { emailRedirectTo: back() } });
      if (mode === 'forgot') res = await sb.auth.resetPasswordForEmail(mail, { redirectTo: back() });
      if (mode === 'newpass') res = await sb.auth.updateUser({ password: pw });
    } catch (err) { res = { error: err }; }
    if (!btn.isConnected) return; // already signed in and moved on
    btn.disabled = false; btn.textContent = action;
    if (res.error) return say(friendly(res.error.message), true);
    if (mode === 'signup' && res.data.user && !res.data.user.identities?.length) return showAuth('signin', 'That email already has an account. Sign in below.', false, mail);
    if (mode === 'signup' && !res.data.session) return showAuth('signin', `Almost there. Open the email we sent to ${mail}, tap the link, then sign in here.`, false, mail);
    if (mode === 'forgot') return say(`Sent. Check ${mail} for the link (and your spam folder).`);
    // signin / newpass: app.js reacts to the sign-in and opens the tracker
  };
  if (matchMedia('(hover: hover)').matches) (email ? $('#pass') : el.querySelector('input'))?.focus();
}

export function hideAuth() {
  const a = document.getElementById('auth');
  a.hidden = true; a.innerHTML = '';
}

/** A message for an email link that didn't work, from the address it brought us to. */
export function linkProblem(params) {
  if (!params.get('error') && !params.get('error_code')) return '';
  return /expired|invalid|denied/.test(params.get('error_code') + params.get('error')) ? 'That email link has expired or was already used. Sign in, or ask for a new one.' : params.get('error_description') || 'That link did not work. Please try again.';
}

function friendly(m = '') {
  if (/invalid login/i.test(m)) return 'Wrong email or password.';
  if (/not confirmed/i.test(m)) return 'Please confirm your email first: open the link we sent you.';
  if (/already registered/i.test(m)) return 'That email already has an account. Try signing in.';
  if (/rate limit|too many/i.test(m)) return 'Too many tries just now. Please wait a few minutes.';
  if (/different from the old/i.test(m)) return 'Please choose a password you have not used before.';
  if (/fetch|network|load failed|timeout/i.test(m)) return "Can't reach the internet. Check your connection and try again.";
  return m || 'Something went wrong. Please try again.';
}
