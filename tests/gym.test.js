import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GYM_DAYS, validateExercise, isValidExercise, formatClock, restRemaining } from '../js/gym.js';
import { loadGym, saveGym, loadGymDone, saveGymDone, loadRest, saveRest } from '../js/storage.js';

const ok = { name: 'Supino', desc: 'Deitado no banco', sets: 3, reps: 12, rest: 60 };
const fake = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const throwing = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };

test('validateExercise aceita um exercício completo e descanso 0', () => {
  assert.equal(validateExercise(ok), null);
  assert.equal(validateExercise({ ...ok, rest: 0, desc: '' }), null);
});

test('validateExercise recusa valores ruins', () => {
  for (const bad of [
    { name: '' }, { name: '   ' }, { name: 'x'.repeat(61) },
    { sets: 0 }, { sets: 100 }, { sets: 1.5 }, { sets: NaN },
    { reps: 0 }, { reps: 1000 },
    { rest: -1 }, { rest: 3601 }, { rest: 1.5 },
    { desc: 'x'.repeat(1001) },
  ]) assert.notEqual(validateExercise({ ...ok, ...bad }), null, JSON.stringify(bad));
});

test('isValidExercise exige id', () => {
  assert.equal(isValidExercise({ id: 'a', ...ok }), true);
  assert.equal(isValidExercise({ id: '', ...ok }), false);
  assert.equal(isValidExercise({ ...ok }), false);
  assert.equal(isValidExercise(null), false);
});

test('formatClock e restRemaining', () => {
  assert.equal(formatClock(90), '1:30');
  assert.equal(formatClock(5), '0:05');
  assert.equal(formatClock(0), '0:00');
  assert.equal(restRemaining(10_500, 10_000), 1);
  assert.equal(restRemaining(9_000, 10_000), 0);
  assert.equal(restRemaining(70_000, 10_000), 60);
});

test('GYM_DAYS: 7 dias, Seg primeiro e Dom último', () => {
  assert.equal(GYM_DAYS.length, 7);
  assert.equal(GYM_DAYS[0].index, 1);
  assert.equal(GYM_DAYS[0].short, 'Seg');
  assert.equal(GYM_DAYS[6].index, 0);
  assert.deepEqual(GYM_DAYS.map(d => d.index).sort(), [0, 1, 2, 3, 4, 5, 6]);
});

test('saveGym/loadGym ida e volta, sempre com os 7 dias', () => {
  const s = fake();
  assert.deepEqual(Object.keys(loadGym(s)), ['0', '1', '2', '3', '4', '5', '6']);
  assert.equal(saveGym({ 1: [{ id: 'a', ...ok }] }, s), true);
  const g = loadGym(s);
  assert.deepEqual(g['1'], [{ id: 'a', ...ok }]);
  assert.deepEqual(g['2'], []);
});

test('loadGym: lixo e itens inválidos', () => {
  for (const raw of ['{{', '[]', '"x"', 'null']) {
    const s = fake();
    s.setItem('app-pessoal:academia', raw);
    assert.deepEqual(loadGym(s)['1'], []);
  }
  const s = fake();
  s.setItem('app-pessoal:academia', JSON.stringify({ 1: [{ id: 'a', ...ok }, { id: 'b', name: '' }, 7] }));
  assert.equal(loadGym(s)['1'].length, 1);
});

test('marcações do dia: outro dia vem zerado', () => {
  const s = fake();
  saveGymDone('2026-12-01', { a: true, b: false }, s);
  assert.deepEqual(loadGymDone('2026-12-01', s), { a: true });
  assert.deepEqual(loadGymDone('2026-12-02', s), {});
});

test('descanso salvo: ida e volta, lixo = null', () => {
  const s = fake();
  assert.equal(loadRest(s), null);
  saveRest({ id: 'a', endAt: 5000, total: 60 }, s);
  assert.deepEqual(loadRest(s), { id: 'a', endAt: 5000, total: 60 });
  saveRest(null, s);
  assert.equal(loadRest(s), null);
  s.setItem('app-pessoal:academia-descanso', '{"id":1}');
  assert.equal(loadRest(s), null);
});

test('store que lança: nada quebra', () => {
  assert.deepEqual(loadGym(throwing)['3'], []);
  assert.deepEqual(loadGymDone('x', throwing), {});
  assert.equal(loadRest(throwing), null);
  assert.equal(saveGym({}, throwing), false);
});
