import { test } from 'node:test';
import assert from 'node:assert/strict';
import academia from '../js/tabs/academia.js';

// Nó de mentira que aceita qualquer método/propriedade: o teste só olha os ouvintes.
const stub = () => new Proxy(function () {}, {
  get: (_, prop) => (prop === Symbol.toPrimitive ? () => '' : prop === 'dataset' ? {} : stub()),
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
  };
}

test('cleanup da Academia remove os ouvintes que ela pôs no #view, no document e no window', () => {
  const docListeners = new Set();
  const winListeners = new Set();
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener: (t, f) => docListeners.add(f),
    removeEventListener: (t, f) => docListeners.delete(f),
    createElement: () => stub(),
  };
  globalThis.window = {
    addEventListener: (t, f) => winListeners.add(f),
    removeEventListener: (t, f) => winListeners.delete(f),
  };
  try {
    const view = fakeView();
    const cleanup = academia.mount(view, { rest: { start() {}, stopFor() {} } });
    assert.ok(view.listeners.length > 0);
    assert.ok(docListeners.size > 0 && winListeners.size > 0);
    cleanup();
    assert.equal(view.listeners.length, 0);
    assert.equal(docListeners.size, 0);
    assert.equal(winListeners.size, 0);
  } finally {
    delete globalThis.document;
    delete globalThis.window;
  }
});

test('trocar de aba com descanso rodando não mexe no timer', () => {
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, createElement: () => stub() };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const calls = [];
  const rest = { start: () => calls.push('start'), stopFor: () => calls.push('stopFor') };
  const realSet = globalThis.setInterval;
  const realClear = globalThis.clearInterval;
  globalThis.setInterval = () => { calls.push('setInterval'); return 1; };
  globalThis.clearInterval = () => { calls.push('clearInterval'); };
  try {
    academia.mount(fakeView(), { rest })();
    assert.deepEqual(calls, []);
  } finally {
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
    delete globalThis.document;
    delete globalThis.window;
  }
});
