// Forwards Swiggy sign-in and Dineout calls for the Table for site, which
// browsers cannot call directly. Nothing is stored or logged, and visitor
// tokens pass straight through.
const SWIGGY = 'https://mcp.swiggy.com';
const PATHS = new Set([
  '/auth/register',
  '/auth/token',
  '/auth/logout',
  '/dineout',
]);
const ORIGINS = new Set([
  'https://srujanakalluru.github.io',
  'http://localhost:5173',
  'http://localhost:5199',
]);
const FORWARDED = ['content-type', 'accept', 'authorization'];

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin');
    if (!ORIGINS.has(origin)) {
      return new Response('Not allowed', { status: 403 });
    }

    const { pathname } = new URL(request.url);
    if (!PATHS.has(pathname)) return new Response('Not found', { status: 404 });

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    const headers = new Headers();
    FORWARDED.forEach((name) => {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    });
    const upstream = await fetch(SWIGGY + pathname, {
      method: 'POST',
      headers,
      body: request.body,
    });

    const reply = new Headers(corsHeaders(origin));
    const type = upstream.headers.get('content-type');
    if (type) reply.set('Content-Type', type);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: reply,
    });
  },
};
