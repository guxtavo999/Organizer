import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

// DOM mínimo: só o que a faixa do descanso usa.
class Node {
  constructor() { this.children = []; this.listeners = {}; this.dataset = {}; this.classes = new Set(); this.textContent = ''; this.hidden = false; }
  get classList() { return { toggle: (c, on) => (on ? this.classes.add(c) : this.classes.delete(c)), contains: c => this.classes.has(c) }; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(f => f !== fn); }
  fire(type) { for (const fn of this.listeners[type] ?? []) fn({ target: this }); }
  find(className) {
    for (const c of this.children) {
      if (c.className === className) return c;
      const hit = c.find(className);
      if (hit) return hit;
    }
    return null;
  }
}

const EX = { id: 'a', name: 'Agachamento', desc: '', sets: 3, reps: 12, rest: 60 };
const START = 1_800_000_000_000;
let doc, win, bar, beeps, data, timer;

function save(key, value) { data.set('app-pessoal:' + key, JSON.stringify(value)); }
const time = () => bar.find('rest-time')?.textContent;
const label = () => bar.find('rest-label')?.textContent;

beforeEach(async () => {
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: START });
  beeps = 0;
  data = new Map();
  doc = new Node();
  doc.visibilityState = 'visible';
  doc.createElement = () => new Node();
  win = new Node();
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.localStorage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k) };
  globalThis.AudioContext = class {
    state = 'running'; currentTime = 0; destination = {};
    createOscillator() { return { frequency: {}, connect: n => n, start: () => { beeps++; }, stop() {} }; }
    createGain() { return { gain: {}, connect: n => n }; }
  };
  save('academia', { 0: [], 1: [EX], 2: [], 3: [], 4: [], 5: [], 6: [] });
  bar = new Node();
  const { createRestTimer } = await import('../js/rest.js');
  timer = createRestTimer(bar);
});

afterEach(() => {
  mock.timers.reset();
  for (const k of ['document', 'window', 'localStorage', 'AudioContext']) delete globalThis[k];
});

test('sem descanso a faixa fica escondida', () => {
  assert.equal(bar.hidden, true);
});

test('a contagem anda e apita uma vez só no fim', () => {
  timer.start(EX);
  assert.equal(bar.hidden, false);
  assert.equal(bar.find('rest-name').textContent, 'Agachamento');
  mock.timers.tick(20_000);
  assert.equal(time(), '0:40');
  assert.equal(beeps, 0);
  mock.timers.tick(40_000);
  assert.equal(label(), 'Descanso acabou');
  assert.equal(beeps, 3); // um aviso = três bipes
  win.fire('focus');
  win.fire('pageshow');
  assert.equal(beeps, 3);
});

test('o botão Parar encerra o descanso e não apita', () => {
  timer.start(EX);
  bar.find('btn').fire('click');
  assert.equal(bar.hidden, true);
  assert.equal(JSON.parse(data.get('app-pessoal:academia-descanso')), null);
  mock.timers.tick(61_000);
  assert.equal(beeps, 0);
});

test('o botão não é recriado a cada tique (um toque no meio não se perde)', () => {
  timer.start(EX);
  const btn = bar.find('btn');
  mock.timers.tick(5_000);
  assert.equal(bar.find('btn'), btn);
});

test('excluir um exercício só encerra o descanso dele', () => {
  timer.start(EX);
  timer.stopFor('outro');
  assert.equal(bar.hidden, false);
  timer.stopFor('a');
  assert.equal(bar.hidden, true);
});

test('ao reabrir o app, o descanso em andamento continua', async () => {
  save('academia-descanso', { id: 'a', endAt: START + 30_000, total: 60 });
  const { createRestTimer } = await import('../js/rest.js');
  bar = new Node();
  createRestTimer(bar);
  mock.timers.tick(10_000);
  assert.equal(time(), '0:20');
});

test('ao voltar muito depois do fim, a faixa antiga some sem apitar', () => {
  timer.start(EX);
  mock.timers.setTime(START + 60_000 + 11 * 60_000);
  doc.fire('visibilitychange');
  assert.equal(bar.hidden, true);
  assert.equal(beeps, 0);
});
