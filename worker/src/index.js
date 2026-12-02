import { DurableObject } from 'cloudflare:workers';
import { ALLOWED_ORIGIN, validateSchedule, isAllowedEndpoint, sendPush } from './push.js';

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

const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
};
const reply = (status, text) => new Response(text, { status, headers: cors });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/') return new Response('ok');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return reply(405, 'método não permitido');
    if (request.headers.get('Origin') !== ALLOWED_ORIGIN) return reply(403, 'origem não permitida');

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 4096) return reply(413, 'grande demais');
      body = JSON.parse(raw);
    } catch {
      return reply(400, 'JSON inválido');
    }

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
