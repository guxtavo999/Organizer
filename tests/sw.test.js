import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const code = readFileSync(join(import.meta.dirname, '../sw.js'), 'utf8');

function load(clients = []) {
  const on = {};
  const shown = [];
  const opened = [];
  const self = {
    addEventListener: (type, fn) => { on[type] = fn; },
    registration: { showNotification: async (title, options) => { shown.push({ title, ...options }); } },
    clients: { matchAll: async () => clients, openWindow: async url => { opened.push(url); } },
  };
  new Function('self', 'caches', 'location', code)(self, {}, { origin: 'https://x' });
  const fire = async (type, event) => {
    let wait;
    on[type]({ ...event, waitUntil: p => { wait = p; } });
    await wait;
  };
  return { fire, shown, opened };
}

test('push com texto mostra o aviso da Agenda', async () => {
  const { fire, shown } = load();
  await fire('push', { data: { json: () => ({ title: 'Hoje: Dentista', body: '15:00', tag: 'k', tab: 'agenda' }) } });
  assert.equal(shown[0].title, 'Hoje: Dentista');
  assert.equal(shown[0].body, '15:00');
  assert.deepEqual(shown[0].data, { tab: 'agenda' });
});

test('push vazio ou estragado continua sendo o alarme do descanso', async () => {
  const { fire, shown } = load();
  await fire('push', { data: null });
  await fire('push', { data: { json: () => { throw new SyntaxError('x'); } } });
  assert.deepEqual(shown.map(n => n.title), ['Descanso acabou', 'Descanso acabou']);
});

test('tocar no aviso abre a Agenda, com o app fechado ou aberto', async () => {
  const notification = { close() {}, data: { tab: 'agenda' } };
  const closed = load();
  await closed.fire('notificationclick', { notification });
  assert.deepEqual(closed.opened, ['./?aba=agenda']);
  const messages = [];
  let focused = 0;
  const open = load([{ focus: async () => { focused++; }, postMessage: m => messages.push(m) }]);
  await open.fire('notificationclick', { notification });
  assert.deepEqual(messages, [{ tab: 'agenda' }]);
  assert.equal(focused, 1);
  const rest = load();
  await rest.fire('notificationclick', { notification: { close() {}, data: null } });
  assert.deepEqual(rest.opened, ['./']);
});
