import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCloud } from '../js/cloud.js';
import { loadRoutineDay, saveRoutineDay, loadDay, saveDay, loadPending } from '../js/storage.js';
import { applySync, applyMark } from '../worker/src/store.js';
import { todayKey } from '../js/date.js';

const DAY = todayKey();
const SUB = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'b'.repeat(22) } };

// App e servidor de verdade (regras do Worker), com rede e relógio de mentira.
function setup({ sub = null } = {}) {
  const map = new Map();
  const store = {
    getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k),
  };
  const net = { online: true, calls: [], data: null, before: null, status: 200 };
  const clock = { t: Date.now() - 60000 }; // o que é gravado no app usa o relógio real, depois do widget
  let changes = 0;
  const cloud = createCloud({
    store,
    now: () => clock.t,
    getSubscription: async () => sub,
    onMarks: () => { changes++; },
    fetch: async (url, init) => {
      net.calls.push([url, init]);
      if (!net.online) throw new TypeError('offline');
      if (net.status !== 200) return new Response('x', { status: net.status });
      if (url.endsWith('/disconnect')) { net.data = null; return new Response('apagado'); }
      const result = applySync(net.data, JSON.parse(init.body), clock.t);
      assert.ok(result, 'o servidor recusou o corpo');
      net.data = result.data;
      await net.before?.();
      return Response.json(result.reply);
    },
  });
  const widget = (kind, id, on, at = clock.t) => {
    net.data = applyMark(net.data, { day: DAY, kind, id, on, at }, clock.t);
    assert.ok(net.data);
  };
  return { store, map, net, clock, cloud, widget, changes: () => changes };
}

test('sem conexão ativada nada é registrado nem enviado', async () => {
  const { store, map, net, cloud } = setup();
  saveRoutineDay(DAY, { 'topiramato-11': true }, store);
  await cloud.sync();
  assert.equal(net.calls.length, 0);
  assert.equal(cloud.connected(), false);
  assert.deepEqual([...map.keys()], ['app-pessoal:rotina:' + DAY]);
});

test('conectar cria a chave e sobe as marcações de hoje que já existiam', async () => {
  const { store, net, cloud } = setup();
  saveRoutineDay(DAY, { 'topiramato-11': true }, store);
  saveDay(DAY, { c1: true }, store);
  const key = cloud.connect();
  assert.match(key, /^[\w-]{43}$/);
  assert.equal(cloud.connect(), key);
  assert.equal(await cloud.sync(), 'ok');
  assert.equal(net.data.marks.rotina[DAY]['topiramato-11'].on, true);
  assert.equal(net.data.marks.agua[DAY].c1.on, true);
  assert.equal(net.calls[0][1].headers.Authorization, 'Bearer ' + key);
  assert.ok(!net.calls[0][0].includes(key));
  assert.deepEqual(loadPending(store), {});
});

test('marca do widget aparece no app e avisa a tela só quando muda algo', async () => {
  const { store, cloud, widget, clock, changes } = setup();
  cloud.connect();
  await cloud.sync();
  clock.t += 1000;
  widget('agua', 'c2', true);
  await cloud.sync();
  assert.deepEqual(loadDay(DAY, store), { c2: true });
  assert.equal(changes(), 1);
  await cloud.sync();
  assert.equal(changes(), 1);
});

test('app sem internet e widget marcando outra coisa: ficam as duas', async () => {
  const { store, net, cloud, widget, clock } = setup();
  cloud.connect();
  await cloud.sync();
  net.online = false;
  clock.t += 1000;
  saveRoutineDay(DAY, { 'skincare-morning': true }, store);
  assert.equal(await cloud.sync(), 'sem-internet');
  widget('rotina', 'topiramato-11', true);
  clock.t = Date.now() + 1000;
  net.online = true;
  assert.equal(await cloud.sync(), 'ok');
  const both = { 'skincare-morning': true, 'topiramato-11': true };
  assert.deepEqual(loadRoutineDay(DAY, store), both);
  assert.equal(net.data.marks.rotina[DAY]['skincare-morning'].on, true);
});

test('desmarcar no app algo marcado antes no widget não volta marcado', async () => {
  const { store, net, cloud, widget, clock } = setup();
  cloud.connect();
  await cloud.sync();
  clock.t += 1000;
  widget('rotina', 'topiramato-11', true);
  await cloud.sync();
  clock.t = Date.now() + 1000;
  saveRoutineDay(DAY, {}, store);
  await cloud.sync();
  assert.deepEqual(loadRoutineDay(DAY, store), {});
  assert.equal(net.data.marks.rotina[DAY]['topiramato-11'].on, false);
});

test('mudança feita durante um envio não se perde', async () => {
  const { store, net, cloud, clock } = setup();
  cloud.connect();
  net.before = () => {
    net.before = null;
    clock.t += 10;
    saveRoutineDay(DAY, { 'topiramato-18': true }, store);
  };
  await cloud.sync();
  assert.deepEqual(loadRoutineDay(DAY, store), { 'topiramato-18': true });
  await cloud.sync();
  assert.equal(net.data.marks.rotina[DAY]['topiramato-18'].on, true);
});

test('chamadas ao mesmo tempo não se atropelam', async () => {
  const { net, cloud } = setup();
  cloud.connect();
  const results = await Promise.all([cloud.sync(), cloud.sync(), cloud.sync()]);
  assert.deepEqual(results, ['ok', 'ok', 'ok']);
  assert.equal(net.calls.length, 2);
});

test('desconectar sem internet mantém a chave; com internet apaga tudo e mantém as listas', async () => {
  const { store, map, net, cloud } = setup();
  saveRoutineDay(DAY, { 'topiramato-11': true }, store);
  cloud.connect();
  await cloud.sync();
  net.online = false;
  assert.equal(await cloud.disconnect(), 'sem-internet');
  assert.equal(cloud.connected(), true);
  net.online = true;
  assert.equal(await cloud.disconnect(), 'ok');
  assert.equal(cloud.connected(), false);
  assert.equal(net.data, null);
  assert.ok(![...map.keys()].some(k => k.includes('nuvem')));
  assert.deepEqual(loadRoutineDay(DAY, store), { 'topiramato-11': true });
});

test('avisos: ligar cria a conexão; inscrição morta desliga e pede uma nova', async () => {
  const { net, cloud, clock } = setup({ sub: SUB });
  assert.equal(await cloud.alertsActive(), false);
  cloud.setAlerts(true);
  assert.equal(cloud.connected(), true);
  await cloud.sync();
  assert.equal(net.data.alerts, true);
  assert.equal(await cloud.alertsActive(), true);
  net.data = { ...net.data, dead: SUB.endpoint };
  clock.t += 1000;
  await cloud.sync();
  assert.equal(await cloud.alertsActive(), false);
  assert.equal(cloud.needsNewSubscription(), true);
});

test('erro do servidor mantém as marcações pendentes', async () => {
  const { store, net, cloud } = setup();
  cloud.connect();
  saveDay(DAY, { c1: true }, store);
  net.status = 500;
  assert.equal(await cloud.sync(), 'erro');
  assert.equal(loadPending(store).agua[DAY].c1.on, true);
});

test('ativar avisos durante um envio não desliga os avisos', async () => {
  const { net, cloud } = setup({ sub: SUB });
  cloud.connect();
  net.before = () => { net.before = null; cloud.setAlerts(true); };
  await cloud.sync();
  assert.equal(await cloud.alertsActive(), true);
  assert.equal(cloud.needsNewSubscription(), false);
  await cloud.sync();
  assert.equal(net.data.alerts, true);
});

test('envio pedido durante um que falhou acontece mesmo assim', async () => {
  const { net, cloud } = setup();
  cloud.connect();
  net.online = false;
  const first = cloud.sync();
  const second = cloud.sync();
  await Promise.all([first, second]);
  assert.equal(net.calls.length, 2);
});

test('nada é enviado enquanto desconecta; se falhar, volta ao normal', async () => {
  const { net, cloud } = setup();
  cloud.connect();
  await cloud.sync();
  const before = net.calls.length;
  const closing = cloud.disconnect();
  assert.equal(await cloud.sync(), 'desconectado');
  assert.equal(await closing, 'ok');
  assert.equal(net.calls.length, before + 1);
  assert.equal(net.data, null);
  cloud.connect();
  net.online = false;
  assert.equal(await cloud.disconnect(), 'sem-internet');
  net.online = true;
  assert.equal(await cloud.sync(), 'ok');
});
