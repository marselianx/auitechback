const ALLOWED_ORIGINS = ['https://marselianx.github.io', 'https://aui.marse.lol'];
const FIREBASE_WEB_KEY = 'AIzaSyB-fnXnXo2X2ZbwYPxMTcWegCryMreX7Og';
const ALLOWED_PATH = /^\/v1beta\/(interactions|models\/[A-Za-z0-9._-]+:generateContent)$/;
const MAX_BODY = 12 * 1024 * 1024;
const verified = new Map();

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Api-Revision',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function reply(status, message, origin) {
  return new Response(JSON.stringify({ error: message }), { status, headers: Object.assign({ 'Content-Type': 'application/json' }, origin ? cors(origin) : {}) });
}

async function signedIn(token) {
  const hit = verified.get(token);
  if (hit && hit > Date.now()) return true;
  const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_KEY, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token })
  });
  if (!res.ok) return false;
  verified.set(token, Date.now() + 5 * 60 * 1000);
  if (verified.size > 500) verified.clear();
  return true;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (!ALLOWED_ORIGINS.includes(origin)) return reply(403, 'Origin not allowed');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'POST') return reply(405, 'Use POST', origin);
    const url = new URL(request.url);
    if (!ALLOWED_PATH.test(url.pathname)) return reply(404, 'Not found', origin);
    if (!env.GEMINI_KEY) return reply(500, 'Server key is not configured', origin);
    const auth = request.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token || !(await signedIn(token))) return reply(401, 'Please sign in', origin);
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_BODY) return reply(413, 'Request too large', origin);
    const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY };
    const rev = request.headers.get('Api-Revision');
    if (rev) headers['Api-Revision'] = rev;
    const upstream = await fetch('https://generativelanguage.googleapis.com' + url.pathname, { method: 'POST', headers, body: request.body });
    const out = new Headers(upstream.headers);
    out.delete('content-encoding'); out.delete('content-length');
    Object.entries(cors(origin)).forEach(([k, v]) => out.set(k, v));
    return new Response(upstream.body, { status: upstream.status, headers: out });
  }
};
