import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS, findFood, foodsInGroup, parseGrams, pickTarget, refGroup, calculate, formatResult, formatDetail } from '../js/gymcalc.js';

const row = (foodId, grams) => ({ foodId, grams: String(grams) });

test('tabela: ids únicos, grupo válido, números ≥ 0, nutriente do grupo > 0 e fonte', () => {
  assert.equal(new Set(FOODS.map(f => f.id)).size, FOODS.length);
  for (const f of FOODS) {
    assert.ok(['carb', 'prot'].includes(f.group), f.id);
    for (const n of ['carb', 'prot', 'kcal']) assert.ok(Number.isFinite(f[n]) && f[n] >= 0, `${f.id}.${n}`);
    assert.ok(f[f.group] > 0, f.id);
    assert.ok(typeof f.source === 'string' && f.source !== '', f.id);
    assert.ok(typeof f.name === 'string' && f.name !== '', f.id);
  }
});

test('tabela: whey Growth tem scoop de 30 g e ~24 g de proteína por scoop', () => {
  const w = findFood('whey');
  assert.deepEqual(w.unit, { one: 'scoop', many: 'scoops', grams: 30 });
  assert.ok(Math.abs(w.prot * 0.3 - 24) <= 1);
});

test('tabela: ovo cozido tem unidade entre 40 e 60 g', () => {
  const ovo = findFood('ovo');
  assert.equal(ovo.unit.one, 'ovo');
  assert.ok(ovo.unit.grams >= 40 && ovo.unit.grams <= 60);
});

test('foodsInGroup filtra pelo grupo na ordem da tabela', () => {
  const carbs = foodsInGroup('carb');
  assert.ok(carbs.length > 0 && carbs.every(f => f.group === 'carb'));
  assert.deepEqual(carbs.map(f => f.id), FOODS.filter(f => f.group === 'carb').map(f => f.id));
});

test('calculate com alimentos fictícios é exato', () => {
  const foods = [
    { id: 'a', name: 'A', group: 'carb', carb: 20, prot: 0, kcal: 100, source: 'x' },
    { id: 'b', name: 'B', group: 'carb', carb: 10, prot: 0, kcal: 50, source: 'x' },
  ];
  const r = calculate([row('a', 100), row('b', 100)], 'a', foods);
  assert.equal(r.status, 'ok');
  assert.equal(r.grams, 150);
  assert.equal(r.amount, 30);
  assert.equal(r.kcal, 150);
  assert.equal(r.units, null);
});

test('soma do cardápio: 120 g arroz + 120 g feijão → arroz entre 170 e 190 g', () => {
  const r = calculate([row('arroz', 120), row('feijao-carioca', 120)], 'arroz');
  assert.equal(r.status, 'ok');
  assert.ok(r.grams >= 170 && r.grams <= 190, String(r.grams));
});

test('alvo igual à origem devolve os mesmos gramas', () => {
  assert.equal(calculate([row('arroz', 120)], 'arroz').grams, 120);
});

test('troca de proteína com unidade: frango → ovos', () => {
  const ovo = findFood('ovo');
  const r = calculate([row('frango-grelhado', 120)], 'ovo');
  assert.equal(r.status, 'ok');
  assert.notEqual(r.units, null);
  assert.equal(r.units, Math.round(r.grams / ovo.unit.grams * 10) / 10);
});

test('grupos misturados não calculam', () => {
  assert.deepEqual(calculate([row('arroz', 120), row('frango-grelhado', 100)], 'arroz'), { status: 'mixed' });
  assert.deepEqual(calculate([row('arroz', 120)], 'frango-grelhado'), { status: 'mixed' });
});

test('parseGrams aceita só inteiros de 1 a 2000', () => {
  for (const t of ['', '0', '2001', '120,5', '120.5', '120 g', 'abc', '-5', null, undefined]) assert.equal(parseGrams(t), null, String(t));
  assert.equal(parseGrams(' 120 '), 120);
  assert.equal(parseGrams('1'), 1);
  assert.equal(parseGrams('2000'), 2000);
});

test('linhas inválidas e alimentos desconhecidos são ignorados', () => {
  assert.deepEqual(calculate([row('arroz', ''), row('arroz', '120,5')], 'arroz'), { status: 'empty' });
  assert.deepEqual(calculate([], 'arroz'), { status: 'empty' });
  assert.equal(calculate([row('sumiu', 100), row('arroz', 100), row('frango-grelhado', '')], 'arroz').grams, 100);
});

test('pickTarget mantém alvo do mesmo grupo e troca o de outro grupo', () => {
  assert.equal(pickTarget([row('feijao-carioca', 120)], 'macarrao'), 'macarrao');
  assert.equal(pickTarget([row('frango-grelhado', 120)], 'arroz'), foodsInGroup('prot')[0].id);
  assert.equal(pickTarget([row('arroz', '')], 'ovo'), foodsInGroup('carb')[0].id);
});

test('formatResult em gramas e em unidades', () => {
  const ovo = findFood('ovo');
  const whey = findFood('whey');
  const arroz = findFood('arroz');
  assert.equal(formatResult({ status: 'ok', grams: 289, units: 5.8 }, ovo), '≈ 5,8 ovos (289 g)');
  assert.equal(formatResult({ status: 'ok', grams: 30, units: 1 }, whey), '≈ 1 scoop (30 g)');
  assert.equal(formatResult({ status: 'ok', grams: 60, units: 2 }, whey), '≈ 2 scoops (60 g)');
  assert.equal(formatResult({ status: 'ok', grams: 178, units: null }, arroz), `≈ 178 g de ${arroz.name}`);
});

test('formatDetail mostra o nutriente do grupo e as kcal', () => {
  assert.equal(formatDetail({ amount: 50, kcal: 228 }, 'carb'), '50 g de carboidrato · 228 kcal');
  assert.equal(formatDetail({ amount: 38.4, kcal: 190 }, 'prot'), '38,4 g de proteína · 190 kcal');
});

test('grupo de referência é o da 1ª linha preenchida (linha vazia não manda)', () => {
  assert.equal(refGroup([row('arroz', ''), row('frango-grelhado', 100)]), 'prot');
  assert.equal(refGroup([row('arroz', ''), row('frango-grelhado', '')]), 'carb');
  assert.equal(pickTarget([row('arroz', ''), row('frango-grelhado', 100)], 'arroz'), foodsInGroup('prot')[0].id);
  const r = calculate([row('arroz', ''), row('frango-grelhado', 100)], 'frango-grelhado');
  assert.equal(r.status, 'ok');
  assert.equal(r.grams, 100);
});

test('ovo: fonte registra de onde vem o peso da unidade', () => {
  assert.match(findFood('ovo').source, /50 g/);
});

test('tabela: goma de tapioca hidratada é carboidrato com 54 a 59 g por 100 g', () => {
  const t = findFood('tapioca');
  assert.equal(t.group, 'carb');
  assert.ok(t.carb >= 54 && t.carb <= 59);
});
