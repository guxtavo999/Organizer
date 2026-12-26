import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { generateKeyPairSync, createECDH, randomBytes } from 'node:crypto';

registerHooks({
  resolve: (spec, ctx, next) => (spec === 'cloudflare:workers'
    ? { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true }
    : next(spec, ctx)),
});
const { default: worker, Organizer } = await import('../worker/src/index.js');

const ORIGIN = 'https://guxtavo999.github.io';
const KEY = 'k'.repeat(43);
const ecdh = createECDH('prime256v1');
const SUB = {
  endpoint: 'https://web.push.apple.com/abc',
  keys: { p256dh: ecdh.generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url') },
};

function fakeEnv() {
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const objects = new Map();
  const env = { VAPID_PUBLIC: 'pub', VAPID_PRIVATE_JWK: JSON.stringify(jwk) };
  env.ORGANIZER = {
    idFromName: name => name,
    get(name) {
      if (!objects.has(name)) {
        const map = new Map();
        const storage = {
          alarm: null,
          get: async k => structuredClone(map.get(k)),
          put: async (k, v) => { map.set(k, structuredClone(v)); },
          deleteAll: async () => map.clear(),
          setAlarm: async at => { storage.alarm = at; },
          deleteAlarm: async () => { storage.alarm = null; },
        };
        const object = new Organizer({ storage }, env);
        object.map = map;
        object.storage = storage;
        objects.set(name, object);
      }
      return objects.get(name);
    },
  };
  return { env, objects };
}

const call = (env, path, body, { key = KEY, origin } = {}) => worker.fetch(new Request('https://w.dev' + path, {
  method: 'POST',
  headers: { ...(key && { Authorization: 'Bearer ' + key }), ...(origin && { Origin: origin }) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
}), env);

const today = () => new Date().toISOString().slice(0, 10);
const inDays = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const syncBody = (extra = {}) => ({
  tasks: [{ id: 't1', time: '', text: 'Skin care' }], cups: [{ id: 'c1', ml: 910 }], goal: 4000,
  agenda: [{ id: 'a1', date: inDays(5), time: '15:00', text: 'Dentista' }],
  tz: 'UTC', alerts: true, subscription: SUB, marks: {}, ...extra,
});

test('sync cria, mark marca, state devolve e disconnect apaga', async () => {
  const { env, objects } = fakeEnv();
  assert.equal((await call(env, '/state', { day: today() })).status, 404);
  assert.equal((await call(env, '/sync', syncBody(), { origin: ORIGIN })).status, 200);
  assert.ok(![...objects.keys()].some(name => name.includes(KEY)), 'a chave não pode virar nome do objeto');
  const res = await call(env, '/mark', { day: today(), kind: 'rotina', id: 't1', on: true, at: Date.now() });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).marks.rotina, { t1: true });
  const again = await (await call(env, '/sync', syncBody(), { origin: ORIGIN })).json();
  assert.equal(again.marks.rotina[today()].t1.on, true);
  assert.equal((await call(env, '/disconnect', {}, { origin: ORIGIN })).status, 200);
  const gone = await call(env, '/state', { day: today() });
  assert.equal(gone.status, 404);
  assert.ok([...objects.values()].every(o => o.map.size === 0 && o.storage.alarm === null));
});

test('portas fechadas: sem chave, chave torta, origem errada, corpo grande ou inválido', async () => {
  const { env } = fakeEnv();
  assert.equal((await call(env, '/state', {}, { key: null })).status, 401);
  assert.equal((await call(env, '/state', {}, { key: 'curta' })).status, 401);
  assert.equal((await call(env, '/sync', syncBody())).status, 403);
  assert.equal((await call(env, '/sync', syncBody(), { origin: 'https://evil.com' })).status, 403);
  assert.equal((await call(env, '/disconnect', {})).status, 403);
  assert.equal((await call(env, '/sync', 'x'.repeat(65537), { origin: ORIGIN })).status, 413);
  assert.equal((await call(env, '/sync', '{', { origin: ORIGIN })).status, 400);
  assert.equal((await call(env, '/sync', syncBody({ goal: 0 }), { origin: ORIGIN })).status, 400);
  assert.equal((await call(env, '/schedule', '{}', {})).status, 403);
});

test('CORS libera o cabeçalho da chave só para o site', async () => {
  const { env } = fakeEnv();
  const res = await worker.fetch(new Request('https://w.dev/sync', { method: 'OPTIONS' }), env);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.match(res.headers.get('Access-Control-Allow-Headers'), /Authorization/);
});

async function dueObject(status) {
  const { env, objects } = fakeEnv();
  await call(env, '/sync', syncBody(), { origin: ORIGIN });
  const object = [...objects.values()].find(o => o.map.size > 0);
  const data = object.map.get('data');
  data.queue[0].at = Date.now() - 1000;
  const calls = [];
  mock.method(globalThis, 'fetch', async (url, init) => { calls.push([url, init]); return new Response(null, { status }); });
  return { object, calls };
}

test('alarme envia o aviso criptografado uma vez e marca o próximo', async t => {
  t.after(() => mock.restoreAll());
  const { object, calls } = await dueObject(201);
  await object.alarm();
  assert.equal(calls.length, 1);
  const [url, init] = calls[0];
  assert.equal(url, SUB.endpoint);
  assert.equal(init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(init.headers.TTL, '43200');
  assert.ok(!Buffer.from(init.body).toString('latin1').includes('Dentista'));
  assert.deepEqual(object.map.get('data').queue.map(r => r.kind), ['d0']);
  assert.equal(object.storage.alarm, object.map.get('data').queue[0].at);
  await object.alarm();
  assert.equal(calls.length, 1);
});

test('410 desliga os avisos; 503 deixa na fila e tenta de novo', async t => {
  t.after(() => mock.restoreAll());
  const gone = await dueObject(410);
  await gone.object.alarm();
  assert.equal(gone.object.map.get('data').dead, SUB.endpoint);
  assert.deepEqual(gone.object.map.get('data').queue, []);
  mock.restoreAll();
  const busy = await dueObject(503);
  await busy.object.alarm();
  assert.equal(busy.object.map.get('data').queue.length, 2);
  assert.ok(busy.object.storage.alarm > Date.now());
});

test('aviso atrasado mais de 12 horas é descartado sem enviar', async t => {
  t.after(() => mock.restoreAll());
  const { object, calls } = await dueObject(201);
  object.map.get('data').queue[0].at = Date.now() - 13 * 3600000;
  await object.alarm();
  assert.equal(calls.length, 0);
  assert.deepEqual(object.map.get('data').queue.map(r => r.kind), ['d0']);
});

test('aviso cancelado enquanto outro era enviado não sai', async t => {
  t.after(() => mock.restoreAll());
  const { env, objects } = fakeEnv();
  await call(env, '/sync', syncBody(), { origin: ORIGIN });
  const object = [...objects.values()].find(o => o.map.size > 0);
  for (const r of object.map.get('data').queue) r.at = Date.now() - 1000;
  let sent = 0;
  mock.method(globalThis, 'fetch', async () => {
    sent++;
    await call(env, '/sync', syncBody({ agenda: [], subscription: null }), { origin: ORIGIN });
    return new Response(null, { status: 201 });
  });
  await object.alarm();
  assert.equal(sent, 1);
});
