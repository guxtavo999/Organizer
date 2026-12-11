import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import gymcalc from '../js/tabs/gymcalc.js';

// Nó de mentira que aceita qualquer método/propriedade: o teste só olha os ouvintes.
const stub = () => new Proxy(function () {}, {
  get: (_, prop) => (prop === Symbol.toPrimitive ? () => '' : prop === Symbol.iterator ? [][Symbol.iterator] : prop === 'dataset' ? {} : stub()),
  set: () => true,
  apply: () => stub(),
});

// #view é o mesmo elemento entre abas: o que a aba pendura nele precisa sair no cleanup.
function fakeView() {
  const listeners = [];
  return {
    listeners,
    addEventListener: (type, fn) => listeners.push([type, fn]),
    removeEventListener: (type, fn) => {
      const i = listeners.findIndex(([t, f]) => t === type && f === fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    set innerHTML(_) {},
    querySelector: () => stub(),
    querySelectorAll: () => [],
  };
}

test('cleanup da Gym Calc remove os ouvintes que ela pôs no #view', () => {
  const view = fakeView();
  const cleanup = gymcalc.mount(view);
  assert.ok(view.listeners.length > 0);
  cleanup();
  assert.equal(view.listeners.length, 0);
});

test('Gym Calc registrada como última aba', () => {
  const app = readFileSync(join(import.meta.dirname, '..', 'js', 'app.js'), 'utf8');
  assert.match(app, /import gymcalc from '\.\/tabs\/gymcalc\.js';/);
  assert.match(app, /const TABS = \[rotina, agua, agenda, academia, gymcalc\];/);
  assert.equal(gymcalc.id, 'gymcalc');
  assert.equal(gymcalc.label, 'Gym Calc');
});
