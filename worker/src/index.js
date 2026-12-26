import { DurableObject } from 'cloudflare:workers';
import { ALLOWED_ORIGIN, validateSchedule, isAllowedEndpoint, sendPush } from './push.js';
import { applySync, applyMark, stateFor, nextAlarm, dueReminders, markSent, expired, DAY_MS } from './store.js';

// Um RestTimer por aparelho (id = endpoint do push). O alarme dispara na hora em que o descanso acaba.
export class RestTimer extends DurableObject {
  async schedule(endpoint, seconds) {
    await this.ctx.storage.put('endpoint', endpoint);
    await this.ctx.storage.setAlarm(Date.now() + seconds * 1000);
  }

  async cancel() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm() {
    const endpoint = await this.ctx.storage.get('endpoint');
    if (!endpoint) return;
    const res = await sendPush(endpoint, this.env);
    console.log('push', new URL(endpoint).host, res.status);
    if (res.status === 429 || res.status >= 500) throw new Error(`push ${res.status}`); // o Cloudflare tenta de novo
    await this.ctx.storage.deleteAll(); // 2xx = enviado; 404/410 = aparelho não existe mais
  }
}

const REMINDER_TTL = 12 * 3600; // s: chega mesmo se o iPhone estiver desligado de manhã
const RETRY_MS = 5 * 60 * 1000;

// Dados dos widgets e avisos: um Organizer por chave (id = SHA-256 da chave). Um alarme só, sempre para o próximo evento.
export class Organizer extends DurableObject {
  async #save(data) {
    await this.ctx.storage.put('data', data);
    await this.ctx.storage.setAlarm(nextAlarm(data));
  }

  async sync(body) {
    const result = applySync(await this.ctx.storage.get('data'), body, Date.now());
    if (!result) return null;
    await this.#save(result.data);
    return result.reply;
  }

  // undefined = chave desconhecida; null = pedido inválido
  async mark(body) {
    const old = await this.ctx.storage.get('data');
    if (!old) return undefined;
    const data = applyMark(old, body, Date.now());
    if (!data) return null;
    await this.#save(data);
    return stateFor(data, body.day);
  }

  async state(day) {
    const data = await this.ctx.storage.get('data');
    if (!data) return undefined;
    if (typeof day !== 'string') return null;
    if (Date.now() - data.lastUse > DAY_MS) await this.#save({ ...data, lastUse: Date.now() });
    return stateFor(data, day);
  }

  async disconnect() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm() {
    let data = await this.ctx.storage.get('data');
    if (!data) return;
    if (expired(data, Date.now())) return this.disconnect();
    for (const r of dueReminders(data, Date.now())) {
      if (!data.queue.some(q => q.key === r.key)) continue; // cancelado enquanto outro era enviado
      let status = 0;
      if (Date.now() - r.at < REMINDER_TTL * 1000) {
        const { endpoint, keys } = data.subscription;
        const text = JSON.stringify({ title: r.title, body: r.body, tag: r.key, tab: 'agenda' });
        try {
          status = (await sendPush(endpoint, this.env, { text, keys, ttl: REMINDER_TTL })).status;
        } catch { status = 503; }
        console.log('aviso', r.kind, status);
        // Outra chamada pode ter mudado os dados durante o envio: relê antes de gravar.
        data = await this.ctx.storage.get('data');
        if (!data) return;
        if (status === 429 || status >= 500) {
          await this.ctx.storage.setAlarm(Date.now() + RETRY_MS);
          return;
        }
        if (status === 404 || status === 410) {
          if (data.subscription?.endpoint === endpoint) data = { ...data, dead: endpoint, queue: [] };
          await this.#save(data);
          return;
        }
      }
      data = markSent(data, r.key, Date.now());
      await this.ctx.storage.put('data', data);
    }
    await this.#save(data);
  }
}

const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
};
const reply = (status, text) => new Response(text, { status, headers: cors });
const json = data => Response.json(data, { headers: { ...cors, 'Cache-Control': 'no-store' } });

// Corpo JSON até `max` caracteres; em erro devolve a Response pronta.
async function readJson(request, max) {
  const raw = await request.text();
  if (raw.length > max) return { error: reply(413, 'grande demais') };
  try { return { body: JSON.parse(raw) }; } catch { return { error: reply(400, 'JSON inválido') }; }
}

async function organizerFor(request, env) {
  const key = /^Bearer ([\w-]{43})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!key) return null;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  const name = [...hash].map(b => b.toString(16).padStart(2, '0')).join('');
  return env.ORGANIZER.get(env.ORGANIZER.idFromName(name));
}

// Widgets e avisos. /state e /mark vêm do Scriptable, que não manda Origin: ali quem protege é a chave.
async function organizerRoute(pathname, request, env, fromSite) {
  const store = await organizerFor(request, env);
  if (!store) return reply(401, 'chave ausente');
  if ((pathname === '/sync' || pathname === '/disconnect') && !fromSite) return reply(403, 'origem não permitida');
  const { body, error } = await readJson(request, 65536);
  if (error) return error;
  if (pathname === '/disconnect') {
    await store.disconnect();
    return reply(200, 'apagado');
  }
  const result = pathname === '/sync' ? await store.sync(body)
    : pathname === '/mark' ? await store.mark(body)
      : await store.state(body?.day);
  if (result === undefined) return reply(404, 'chave desconhecida');
  return result === null ? reply(400, 'pedido inválido') : json(result);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return new Response('ok');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return reply(405, 'método não permitido');
    const fromSite = request.headers.get('Origin') === ALLOWED_ORIGIN;
    if (['/sync', '/state', '/mark', '/disconnect'].includes(pathname)) return organizerRoute(pathname, request, env, fromSite);
    if (!fromSite) return reply(403, 'origem não permitida');

    const { body, error } = await readJson(request, 4096);
    if (error) return error;

    if (pathname === '/schedule') {
      const job = validateSchedule(body);
      if (!job) return reply(400, 'pedido inválido');
      await env.REST.get(env.REST.idFromName(job.endpoint)).schedule(job.endpoint, job.seconds);
      return reply(200, 'agendado');
    }
    if (pathname === '/cancel') {
      const endpoint = body?.endpoint;
      if (typeof endpoint !== 'string' || !isAllowedEndpoint(endpoint)) return reply(400, 'pedido inválido');
      await env.REST.get(env.REST.idFromName(endpoint)).cancel();
      return reply(200, 'cancelado');
    }
    return reply(404, 'não encontrado');
  },
};
