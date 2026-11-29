// Per-visitor Swiggy sign-in: OAuth 2.1 with PKCE and dynamic client
// registration. Tokens stay in this browser only.
import { SWIGGY_API } from '../config.js';

// The connect page is opened in the browser, so it always uses Swiggy itself.
const BASE = 'https://mcp.swiggy.com';
const API = SWIGGY_API || BASE;
const STORE = 'table-for:swiggy';
const PENDING = 'table-for:swiggy-pending';
const EXPIRY_MARGIN_MS = 60 * 1000;

export class AuthError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

function read(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}

function write(storage, key, value) {
  try {
    if (value == null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked; sign-in then lasts until the page closes.
  }
}

let memory = null;

function saved() {
  return memory || read(localStorage, STORE);
}

function save(value) {
  memory = value;
  write(localStorage, STORE, value);
}

export function redirectUri() {
  return window.location.origin + window.location.pathname;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function randomString() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function challengeOf(verifier) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier)
  );
  return base64url(new Uint8Array(digest));
}

async function post(path, body) {
  try {
    return await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError(
      'blocked',
      'Your browser blocked the request to Swiggy (a network or CORS ' +
        'restriction), so nothing was sent.'
    );
  }
}

async function registerClient() {
  const uri = redirectUri();
  const known = saved()?.client;
  if (known?.redirectUri === uri) return known.id;

  const res = await post('/auth/register', {
    client_name: 'Table for',
    redirect_uris: [uri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: 'mcp:tools',
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new AuthError(
      'registration',
      `Swiggy refused to register this site (HTTP ${res.status}` +
        `${detail ? `: ${detail.slice(0, 160)}` : ''}).`
    );
  }
  const { client_id: id } = await res.json();
  save({ ...saved(), client: { id, redirectUri: uri } });
  return id;
}

export async function startSignIn() {
  const clientId = await registerClient();
  const verifier = randomString();
  const state = randomString();
  write(sessionStorage, PENDING, { verifier, state, clientId });

  const url = new URL(BASE + '/auth/authorize');
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri(),
    code_challenge: await challengeOf(verifier),
    code_challenge_method: 'S256',
    state,
    scope: 'mcp:tools',
  });
  window.location.assign(url);
}

function keepTokens(client, tokens) {
  save({
    client,
    tokens: {
      access: tokens.access_token,
      refresh: tokens.refresh_token,
      expiresAt: Date.now() + (tokens.expires_in || 3600) * 1000,
    },
  });
}

// Finishes a sign-in when Swiggy sends the visitor back with ?code=…
export async function completeSignIn() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('code') && !params.has('error')) return null;

  const pending = read(sessionStorage, PENDING);
  write(sessionStorage, PENDING, null);
  window.history.replaceState({}, '', redirectUri());

  if (params.has('error')) {
    throw new AuthError('declined', 'Connecting was cancelled.');
  }
  if (!pending || pending.state !== params.get('state')) {
    throw new AuthError('state', 'The connection could not be verified. Try again.');
  }
  const res = await post('/auth/token', {
    grant_type: 'authorization_code',
    code: params.get('code'),
    code_verifier: pending.verifier,
    redirect_uri: redirectUri(),
    client_id: pending.clientId,
  });
  if (!res.ok) throw new AuthError('token', 'The connection did not complete.');
  keepTokens(saved()?.client, await res.json());
  return true;
}

export function isSignedIn() {
  return Boolean(saved()?.tokens);
}

let refreshing = null;

async function refresh() {
  const { client, tokens } = saved();
  const res = await post('/auth/token', {
    grant_type: 'refresh_token',
    refresh_token: tokens.refresh,
    client_id: client?.id,
  });
  if (!res.ok) {
    save({ client });
    throw new AuthError('expired', 'Your Swiggy connection ended. Connect again.');
  }
  keepTokens(client, await res.json());
}

export async function getAccessToken({ force = false } = {}) {
  const current = saved();
  if (!current?.tokens) {
    throw new AuthError('expired', 'Connect to continue.');
  }
  if (force || current.tokens.expiresAt - Date.now() < EXPIRY_MARGIN_MS) {
    // Parallel calls share one refresh, since each refresh replaces the
    // refresh token and a second one would use a spent token.
    refreshing ??= refresh().finally(() => {
      refreshing = null;
    });
    await refreshing;
  }
  return saved().tokens.access;
}

export async function signOut() {
  const current = saved();
  save(current?.client ? { client: current.client } : null);
  if (!current?.tokens) return;
  try {
    await fetch(API + '/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${current.tokens.access}` },
    });
  } catch {
    // The local session is already cleared.
  }
}
