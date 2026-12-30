import React, { useEffect, useState } from 'react';
import { supabase, supabaseConfigured } from './supabase';
import { setStorageUser } from './storage';

export function AuthGate({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!alive) return;
      if (sessionError) setError(sessionError.message);
      setSession(data?.session || null);
      setStorageUser(data?.session?.user?.id || null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setStorageUser(nextSession?.user?.id || null);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const result = mode === 'signup'
        ? await supabase.auth.signUp({ email: email.trim(), password })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) {
        setMessage('Check your email to confirm your account, then return here to sign in.');
      } else if (mode === 'signup') {
        setMessage('Your account has been created.');
      }
    } catch (err) { setError(err.message || 'Authentication failed.'); }
    finally { setBusy(false); }
  }

  if (loading) return <AuthShell><p>Establishing secure session…</p></AuthShell>;
  if (!supabaseConfigured) return <AuthShell>
    <p className="auth-eyebrow">SYSTEM CONFIGURATION</p><h1>IMPERIUM</h1>
    <p>Supabase is not configured yet. Add the project URL and publishable key to the local environment, then restart the development server.</p>
    <p className="auth-help">Required variables: <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>.</p>
    <p className="auth-warning">Private workspace access is disabled until Supabase is configured. Do not enter confidential information.</p>
  </AuthShell>;
  if (!session) return <AuthShell>
    <p className="auth-eyebrow">PERSONAL COMMAND SYSTEM</p><h1>IMPERIUM</h1>
    <p className="auth-subtitle">Your ambition. Your discipline. Your domain.</p>
    <div className="auth-tabs"><button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); setMessage(''); }}>Sign in</button><button className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); setMessage(''); }}>Create account</button></div>
    <form onSubmit={submit} className="auth-form">
      <label>Email<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength="8" value={password} onChange={e => setPassword(e.target.value)} required /></label>
      <button className="auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Enter IMPERIUM'}</button>
    </form>
    {message && <p className="auth-message">{message}</p>}{error && <p className="auth-error" role="alert">{error}</p>}
    <p className="auth-help">Each person should create and use their own account. Your data is stored separately under your authenticated user ID.</p>
  </AuthShell>;
  const signOut = async () => {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) throw signOutError;
  };
  return <>{React.cloneElement(children, { key: session.user.id, userId: session.user.id, onSignOut: signOut })}</>;
}

function AuthShell({ children }) {
  return <main className="auth-screen"><section className="auth-panel">{children}</section></main>;
}
