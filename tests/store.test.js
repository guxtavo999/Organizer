import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySync, applyMark, stateFor, nextAlarm, dueReminders, markSent, expired, DAY_MS } from '../worker/src/store.js';

const NOW = Date.parse('2026-12-26T15:00:00Z'); // 12:00 em São Paulo
const TODAY = '2026-12-26';
const SUB = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'BP' + 'a'.repeat(85), auth: 'b'.repeat(22) } };
const body = (extra = {}) => ({
  tasks: [{ id: 't1', time: '', text: 'Skin care' }, { id: 't2', time: '11:00', text: 'Remédio' }],
  cups: [{ id: 'c1', ml: 910 }], goal: 4000,
  agenda: [{ id: 'a1', date: '2027-01-02', time: '15:00', text: 'Dentista' }],
  tz: 'America/Sao_Paulo', alerts: true, subscription: SUB, marks: {}, ...extra,
});
const mark = (on, at, id = 't1', day = TODAY) => ({ rotina: { [day]: { [id]: { on, at } } } });
const sync = (data, extra, now = NOW) => applySync(data, body(extra), now);

test('applySync guarda as listas e recusa corpo inválido', () => {
  const { data } = sync(null);
  assert.deepEqual(stateFor(data, TODAY).tasks.map(t => t.id), ['t1', 't2']);
  for (const bad of [null, [], {}, body({ tasks: 'x' }), body({ goal: 1 }), body({ tz: 'Marte/Base' }), body({ tasks: [{ id: 't1' }] }),
    body({ subscription: { endpoint: 'https://evil.com/', keys: SUB.keys } })]) {
    assert.equal(applySync(null, bad, NOW), null);
  }
});

test('marcações: vence a mais recente e desmarcar também fica guardado', () => {
  let { data } = sync(null, { marks: mark(true, NOW - 1000) });
  data = applyMark(data, { day: TODAY, kind: 'rotina', id: 't1', on: false, at: NOW - 500 }, NOW);
  assert.deepEqual(stateFor(data, TODAY).marks.rotina, {});
  const again = sync(data, { marks: mark(true, NOW - 1000) }); // marcação antiga chega de novo
  assert.deepEqual(stateFor(again.data, TODAY).marks.rotina, {});
  assert.deepEqual(again.reply.marks.rotina[TODAY].t1, { on: false, at: NOW - 500 });
});

test('horário no futuro vale como agora, e dia velho sai', () => {
  const { data } = sync(null, { marks: { rotina: { [TODAY]: { t1: { on: true, at: NOW + 9e9 } }, '2026-11-20': { t1: { on: true, at: 5 } } } } });
  assert.equal(data.marks.rotina[TODAY].t1.at, NOW);
  assert.equal(data.marks.rotina['2026-11-20'], undefined);
});

test('chaves perigosas não viram marcação', () => {
  const marks = JSON.parse(`{"rotina":{"${TODAY}":{"__proto__":{"on":true,"at":1}},"__proto__":{"x":{"on":true,"at":1}}}}`);
  const { data } = sync(null, { marks });
  assert.deepEqual(stateFor(data, TODAY).marks, { rotina: {}, agua: {} });
  assert.equal({}.x, undefined);
});

test('applyMark recusa item que não existe, dia distante e tipo errado', () => {
  const { data } = sync(null);
  const ok = { day: TODAY, kind: 'agua', id: 'c1', on: true, at: NOW };
  assert.deepEqual(stateFor(applyMark(data, ok, NOW), TODAY).marks.agua, { c1: true });
  for (const bad of [{ id: 'zzz' }, { day: '2026-12-01' }, { day: '2027-01-10' }, { kind: 'x' }, { on: 1 }, { at: 'a' }]) {
    assert.equal(applyMark(data, { ...ok, ...bad }, NOW), null, JSON.stringify(bad));
  }
});

test('avisos: só os futuros entram na fila e saem na hora certa', () => {
  const { data } = sync(null); // o de 7 dias era hoje às 09:00, já passou
  assert.deepEqual(data.queue.map(r => r.kind), ['d3', 'd0']);
  const at = data.queue[0].at;
  assert.equal(nextAlarm(data), at);
  assert.deepEqual(dueReminders(data, at - 1), []);
  assert.deepEqual(dueReminders(data, at).map(r => r.kind), ['d3']);
});

test('aviso vencido e não enviado continua na fila depois de sincronizar; enviado não volta', () => {
  let { data } = sync(null);
  const at = data.queue[0].at;
  ({ data } = sync(data, {}, at + 1000));
  assert.deepEqual(dueReminders(data, at + 1000).map(r => r.kind), ['d3']);
  data = markSent(data, data.queue[0].key, at + 2000);
  ({ data } = sync(data, { tz: 'Pacific/Honolulu' }, at + 3000)); // novo fuso joga o horário para o futuro
  assert.deepEqual(data.queue.map(r => r.kind), ['d0']);
});

test('editar refaz, excluir cancela e desligar esvazia a fila', () => {
  let { data } = sync(null);
  const old = data.queue.map(r => r.key);
  ({ data } = sync(data, { agenda: [{ id: 'a1', date: '2027-01-20', time: '15:00', text: 'Dentista' }] }));
  assert.equal(data.queue.length, 3);
  assert.ok(data.queue.every(r => !old.includes(r.key)));
  assert.deepEqual(sync(data, { agenda: [] }).data.queue, []);
  assert.deepEqual(sync(data, { alerts: false }).data.queue, []);
  assert.deepEqual(sync(data, { subscription: null }).data.queue, []);
});

test('inscrição que deixou de existir: a resposta diz que os avisos estão desligados', () => {
  const { data } = sync(null);
  const r = sync({ ...data, dead: SUB.endpoint });
  assert.equal(r.reply.alerts, false);
  assert.deepEqual(r.data.queue, []);
  const fresh = sync(r.data, { subscription: { ...SUB, endpoint: 'https://web.push.apple.com/nova' } });
  assert.equal(fresh.reply.alerts, true);
});

test('limpeza: 90 dias sem uso, mas nunca antes do último compromisso + 90 dias', () => {
  const none = sync(null, { agenda: [] }).data;
  assert.equal(expired(none, NOW + 89 * DAY_MS), false);
  assert.equal(expired(none, NOW + 91 * DAY_MS), true);
  assert.ok(nextAlarm(none) > NOW + 89 * DAY_MS);
  const far = sync(null, { agenda: [{ id: 'a', date: '2027-06-01', time: '10:00', text: 'x' }] }).data;
  assert.equal(expired(far, NOW + 91 * DAY_MS), false);
  assert.equal(expired(far, Date.parse('2027-09-05T00:00:00Z')), true);
});
