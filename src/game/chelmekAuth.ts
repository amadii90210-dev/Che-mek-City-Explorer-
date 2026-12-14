import { isStaticHost } from './chelmekAssetUrl';

export interface AuthUser {
  id: string;
  nick: string;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export function validateNickInput(raw: string): string | null {
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if (collapsed.length < 3 || collapsed.length > 18) {
    return 'Nick musi mieć od 3 do 18 znaków.';
  }
  if (!/^[\p{L}\p{N}_\- ]+$/u.test(collapsed)) {
    return 'Nick może zawierać tylko litery, cyfry, spacje oraz _ i -.';
  }
  return null;
}

export function validatePasswordInput(raw: string): string | null {
  if (raw.length < 4 || raw.trim().length === 0) {
    return 'Hasło musi mieć co najmniej 4 znaki.';
  }
  if (raw.length > 72) {
    return 'Hasło może mieć maksymalnie 72 znaki.';
  }
  return null;
}

async function postAuth(endpoint: '/api/auth/register' | '/api/auth/login', nick: string, password: string): Promise<AuthSession> {
  const cleanNick = nick.trim().replace(/\s+/g, ' ');
  const isStatic = isStaticHost();

  if (isStatic) {
    // Client-side instant session for static GitHub Pages deployment
    const uid = `u_${cleanNick.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Math.abs(cleanNick.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0))}`;
    const token = `static_jwt_${uid}_${Date.now()}`;
    return {
      token,
      user: { id: uid, nick: cleanNick },
    };
  }

  const baseUrl = typeof window !== 'undefined' && window.location.protocol.startsWith('http') ? window.location.origin : '';
  const url = `${baseUrl}${endpoint}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nick: cleanNick, password }),
  });

  let data: { token?: string; user?: AuthUser; error?: string } = {};
  try {
    data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
  } catch {
    // non-JSON response
  }

  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Błąd połączenia z serwerem logowania.');
  }

  return { token: data.token, user: data.user };
}

export async function registerAccount(nick: string, password: string): Promise<AuthSession> {
  const nickErr = validateNickInput(nick);
  if (nickErr) throw new Error(nickErr);
  const passErr = validatePasswordInput(password);
  if (passErr) throw new Error(passErr);
  return postAuth('/api/auth/register', nick, password);
}

export async function loginAccount(nick: string, password: string): Promise<AuthSession> {
  const nickErr = validateNickInput(nick);
  if (nickErr) throw new Error(nickErr);
  const passErr = validatePasswordInput(password);
  if (passErr) throw new Error(passErr);
  return postAuth('/api/auth/login', nick, password);
}

export async function logoutAccount(token: string | null | undefined): Promise<void> {
  if (!token || isStaticHost()) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore network failure on logout
  }
}
