// Lógica pura do envio de push (roda no Cloudflare Worker e no Node, para teste).
// O push do descanso vai SEM corpo: o service worker do app já sabe o que mostrar, e basta o `endpoint`.
// O dos avisos da Agenda leva texto criptografado (encrypt.js) e precisa também das chaves da inscrição.
import { encryptPayload } from './encrypt.js';

export const ALLOWED_ORIGIN = 'https://guxtavo999.github.io';
const SUBJECT = 'https://guxtavo999.github.io/app-pessoal/';
const MAX_SECONDS = 3600;

const EXACT_HOSTS = ['fcm.googleapis.com'];
const HOST_SUFFIXES = ['.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com'];

// Só provedores de push conhecidos: o servidor nunca deve chamar endereço escolhido por qualquer um.
export function isAllowedEndpoint(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  return EXACT_HOSTS.includes(u.hostname) || HOST_SUFFIXES.some(s => u.hostname.endsWith(s));
}

// Corpo do POST /schedule → { endpoint, seconds } ou null.
export function validateSchedule(body) {
  const endpoint = body?.subscription?.endpoint;
  const seconds = body?.seconds;
  if (typeof endpoint !== 'string' || !isAllowedEndpoint(endpoint)) return null;
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_SECONDS) return null;
  return { endpoint, seconds };
}

const enc = new TextEncoder();

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const b64urlJson = obj => b64url(enc.encode(JSON.stringify(obj)));

// Cabeçalho Authorization (VAPID, RFC 8292): JWT ES256 com aud = origem do provedor de push.
export async function makeVapidHeader(endpoint, publicKey, privateJwk, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const input = b64urlJson({ typ: 'JWT', alg: 'ES256' }) + '.'
    + b64urlJson({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: SUBJECT });
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(input)));
  return `vapid t=${input}.${b64url(sig)}, k=${publicKey}`;
}

// Sem `message`: push vazio (alarme do descanso). Com { text, keys, ttl }: texto criptografado (avisos da Agenda).
export async function sendPush(endpoint, env, message = null) {
  const authorization = await makeVapidHeader(endpoint, env.VAPID_PUBLIC, JSON.parse(env.VAPID_PRIVATE_JWK));
  const headers = { Authorization: authorization, TTL: String(message?.ttl ?? 120), Urgency: 'high' };
  if (!message) return fetch(endpoint, { method: 'POST', headers });
  headers['Content-Encoding'] = 'aes128gcm';
  headers['Content-Type'] = 'application/octet-stream';
  return fetch(endpoint, { method: 'POST', headers, body: await encryptPayload(message.text, message.keys) });
}
