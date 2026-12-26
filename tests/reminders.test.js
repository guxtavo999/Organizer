import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remindersFor, zonedTime } from '../worker/src/reminders.js';

const SP = 'America/Sao_Paulo';
const iso = ms => new Date(ms).toISOString();
const item = (date, time, text = 'Dentista') => ({ id: 'a1', date, time, text });

test('zonedTime converte o horário local, inclusive com horário de verão', () => {
  assert.equal(iso(zonedTime('2027-01-02', '09:00', SP)), '2027-01-02T12:00:00.000Z');
  assert.equal(iso(zonedTime('2027-07-02', '09:00', 'Europe/Lisbon')), '2027-07-02T08:00:00.000Z');
  assert.equal(iso(zonedTime('2027-01-02', '09:00', 'Europe/Lisbon')), '2027-01-02T09:00:00.000Z');
  assert.equal(iso(zonedTime('2027-01-02', '00:30', 'Asia/Tokyo')), '2027-01-01T15:30:00.000Z');
});

test('avisos: 7 e 3 dias antes às 09:00, no dia às 08:00, passando pela virada do ano', () => {
  const list = remindersFor(item('2027-01-02', '15:00'), SP);
  assert.deepEqual(list.map(r => [r.kind, iso(r.at), r.title, r.body]), [
    ['d7', '2026-12-26T12:00:00.000Z', 'Em 7 dias: Dentista', 'Sáb 02/01 às 15:00'],
    ['d3', '2026-12-30T12:00:00.000Z', 'Em 3 dias: Dentista', 'Sáb 02/01 às 15:00'],
    ['d0', '2027-01-02T11:00:00.000Z', 'Hoje: Dentista', '15:00'],
  ]);
  assert.equal(new Set(list.map(r => r.key)).size, 3);
});

test('compromisso antes das 09:00 avisa 1 hora antes; às 09:00 em ponto avisa às 08:00', () => {
  const d0 = (date, time) => remindersFor(item(date, time), SP).find(r => r.kind === 'd0');
  assert.equal(iso(d0('2027-01-02', '07:30').at), '2027-01-02T09:30:00.000Z');
  assert.equal(iso(d0('2027-01-02', '09:00').at), '2027-01-02T11:00:00.000Z');
});

test('compromisso de madrugada: o aviso sai na véspera e não diz "Hoje"', () => {
  const r = remindersFor(item('2027-01-02', '00:30'), SP).find(x => x.kind === 'd0');
  assert.equal(iso(r.at), '2027-01-02T02:30:00.000Z'); // 23:30 do dia 1 em São Paulo
  assert.equal(r.title, 'Em 1 hora: Dentista');
});

test('texto muito longo é cortado para caber no push', () => {
  const r = remindersFor(item('2027-01-02', '15:00', '💊'.repeat(3000)), SP)[0];
  assert.ok(new TextEncoder().encode(r.title).length < 1000);
  assert.ok(r.title.endsWith('…'));
});
