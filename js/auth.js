// Sign in, create account, forgot password.
import { getClient, DEMO } from './supabase.js?v=20261226011511';
import { esc } from './ui.js?v=20261226011511';

let el;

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
        ${mode !== 'newpass' ? `<label>Email<input type="email" id="email" autocomplete="email" required></label>` : ''}
        ${mode === 'signin' || mode === 'signup' || mode === 'newpass' ? `<label>${mode === 'newpass' ? 'New password' : 'Password'}<input type="password" id="pass" autocomplete="${mode === 'signin' ? 'current-password' : 'new-password'}" minlength="6" required></label>` : ''}
        <button class="btn primary" type="submit">${{ signin: 'Sign in', signup: 'Create account', forgot: 'Send reset link', newpass: 'Save password' }[mode]}</button>
        <p class="msg" id="amsg" role="alert">${esc(message)}</p>
        ${mode === 'signin' ? `<button class="switch" type="button" data-go="signup">New here? Create an account</button><button class="switch" type="button" data-go="forgot">Forgot password?</button>` : ''}
        ${mode === 'signup' || mode === 'forgot' ? `<button class="switch" type="button" data-go="signin">Back to sign in</button>` : ''}
      </form>
    </div>`;

  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => showAuth(b.dataset.go));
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
