import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { todayKey } from '../js/date.js';

const code = readFileSync(join(import.meta.dirname, '../widget/organizer.js'), 'utf8');
const AsyncFunction = (async () => {}).constructor;
const KEY = 'k'.repeat(43);
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return todayKey(d); };

const STATE = () => ({
  tasks: [
    { id: 't1', time: '', text: 'Skin care' }, { id: 't2', time: '', text: 'Remédios' }, { id: 't3', time: '00:00', text: 'Topiramato' },
    { id: 't4', time: '23:59', text: 'Alongar' }, { id: 't5', time: '', text: 'Ler' },
  ],
  cups: [910, 910, 910, 1000, 1000, 1000].map((ml, i) => ({ id: 'c' + (i + 1), ml })),
  goal: 4000,
  agenda: [
    { id: 'a0', date: day(-1), time: '10:00', text: 'Passado' }, { id: 'a2', date: day(2), time: '09:00', text: 'Reunião' },
    { id: 'a1', date: day(0), time: '23:59', text: 'Dentista' },
  ],
  marks: { rotina: { t1: true, t2: true }, agua: { c1: true, c2: true } },
});

// Scriptable de mentira: monta uma árvore com textos e ações.
class Node {
  constructor() { this.children = []; }
  add(node) { this.children.push(node); return node; }
  addStack() { return this.add(new Node()); }
  addText(text) { assert.equal(typeof text, 'string'); return this.add({ text }); }
  addSpacer() { return this.add({}); }
  setPadding() {} layoutHorizontally() {} layoutVertically() {} centerAlignContent() {} topAlignContent() {} bottomAlignContent() {}
  setAction(title, options) { this.action = { title, ...options }; }
  walk() { return [this, ...this.children.flatMap(c => (c.walk ? c.walk() : [c]))]; }
  get texts() { return this.walk().map(n => n.text).filter(Boolean); }
  get actions() { return this.walk().map(n => n.action).filter(Boolean); }
}

async function run({ family = 'medium', param = 'rotina', action = null, status = 200, state = STATE(), online = true, key = KEY, files = new Map() } = {}) {
  const calls = [];
  let shown = null;
  class Request {
    constructor(url) { this.url = url; }
    async loadString() {
      calls.push({ url: this.url, method: this.method, headers: this.headers, body: JSON.parse(this.body) });
      if (!online) throw new Error('offline');
      const st = typeof status === 'function' ? status(this.url) : status;
      this.response = { statusCode: st };
      return st === 200 ? JSON.stringify(state) : 'x';
    }
  }
  const font = new Proxy({}, { get: () => () => ({}) });
  class Color { static dynamic() { return {}; } static white() { return {}; } }
  const fm = {
    documentsDirectory: () => '/d', joinPath: (a, b) => a + '/' + b, fileExists: p => files.has(p),
    readString: p => files.get(p), writeString: (p, s) => files.set(p, s), remove: p => files.delete(p),
  };
  const globals = {
    config: { runsInWidget: true, widgetFamily: family }, args: { widgetParameter: param, widgetAction: action },
    Script: { setWidget: w => { shown = w; }, complete() {} }, ListWidget: Node, Request, Font: font, Color,
    Size: class {}, FileManager: { local: () => fm }, Alert: class {}, Pasteboard: { paste: () => '' },
    Keychain: { contains: () => key !== null, get: () => key, set() {}, remove() {} },
  };
  await new AsyncFunction(...Object.keys(globals), code)(...Object.values(globals));
  assert.ok(shown, 'o widget precisa sempre mostrar algo');
  return { widget: shown, calls, files, text: shown.texts.join(' | ') };
}

test('o arquivo não traz chave', () => {
  assert.doesNotMatch(code, /['"`][\w-]{43}['"`]/);
});

test('Rotina: contador, tarefas e um toque por tarefa', async () => {
  const { widget, text, calls } = await run();
  assert.match(text, /2 de 5/);
  assert.match(text, /Topiramato/);
  assert.equal(widget.actions.length, 5);
  assert.equal(widget.actions.find(a => a.id.endsWith('t1')).id, 'rotina|0|t1');
  assert.equal(widget.actions.find(a => a.id.endsWith('t3')).id, 'rotina|1|t3');
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + KEY);
  assert.ok(calls[0].url.endsWith('/state') && calls[0].body.day === todayKey());
  assert.ok(widget.refreshAfterDate > new Date());
});

test('Rotina pequena com muitas tarefas: pendentes primeiro, na ordem do app, e diz quantas faltam', async () => {
  const { widget, text } = await run({ family: 'small' });
  assert.deepEqual(widget.actions.map(a => a.id), ['rotina|1|t3', 'rotina|1|t4', 'rotina|1|t5']);
  assert.match(text, /\+2 tarefas/);
});

test('Rotina completa diz que está tudo feito e ainda deixa desmarcar', async () => {
  const state = STATE();
  state.marks.rotina = { t1: true, t2: true, t3: true, t4: true, t5: true };
  const { widget, text } = await run({ state });
  assert.match(text, /Tudo feito hoje/);
  assert.equal(widget.actions.length, 5);
});

test('Água: um toque por copo, total diante da meta e nada além disso', async () => {
  for (const family of ['small', 'medium', 'large']) {
    const { widget, text } = await run({ param: 'agua', family });
    assert.match(text, /1,82 \/ 4 L/);
    assert.equal(widget.actions.length, 6, family);
    assert.equal(widget.actions[0].id, 'agua|0|c1');
    assert.equal(widget.actions[2].id, 'agua|1|c3');
  }
  const many = STATE();
  many.cups = Array.from({ length: 20 }, (_, i) => ({ id: 'c' + (i + 1), ml: 200 }));
  assert.equal((await run({ param: 'Água', family: 'medium', state: many })).widget.actions.length, 20);
  const small = await run({ param: 'agua', family: 'small', state: many });
  assert.equal(small.widget.actions.length, 6);
  assert.equal(small.widget.actions[0].id, 'agua|1|c3');
});

test('Agenda: próximos em ordem, sem os passados e sem toque', async () => {
  const { widget, text } = await run({ param: 'agenda' });
  assert.doesNotMatch(text, /Passado/);
  assert.ok(text.indexOf('Dentista') < text.indexOf('Reunião'));
  assert.match(text, /Hoje/);
  assert.equal(widget.actions.length, 0);
  assert.match((await run({ param: 'agenda', state: { ...STATE(), agenda: [] } })).text, /Nenhum compromisso/);
});

test('tela de bloqueio: resumo, próximas tarefas pelo nome e próximo copo', async () => {
  const rot = await run({ family: 'accessoryRectangular' });
  assert.match(rot.text, /2 de 5/);
  assert.match(rot.text, /Topiramato/);
  assert.equal(rot.widget.actions[0].id, 'rotina|1|t3');
  const agua = await run({ family: 'accessoryRectangular', param: 'agua' });
  assert.match(agua.text, /1,82 \/ 4 L/);
  assert.deepEqual(agua.widget.actions.map(a => a.id), ['agua|1|c3']);
  assert.match((await run({ family: 'accessoryRectangular', param: 'agenda' })).text, /Hoje.*Dentista/);
  for (const family of ['accessoryCircular', 'accessoryInline']) {
    for (const param of ['rotina', 'agua', 'agenda']) assert.ok((await run({ family, param })).text.length > 0);
  }
});

test('tocar manda a marcação para o dia de hoje, mesmo num widget desenhado ontem', async () => {
  const files = new Map([['/d/organizer-widget.json', JSON.stringify({ day: day(-1), state: STATE() })]]);
  const { calls } = await run({ action: { id: 'rotina|1|t3' }, files });
  assert.ok(calls[0].url.endsWith('/mark'));
  const { at, ...body } = calls[0].body;
  assert.deepEqual(body, { day: todayKey(), kind: 'rotina', id: 't3', on: true });
  assert.ok(Math.abs(Date.now() - at) < 5000);
});

test('item apagado no app: o toque é recusado e o widget se atualiza', async () => {
  const { calls, text } = await run({ action: { id: 'rotina|1|velho' }, status: url => (url.endsWith('/mark') ? 400 : 200) });
  assert.deepEqual(calls.map(c => c.url.split('/').pop()), ['mark', 'state']);
  assert.match(text, /2 de 5/);
});

test('sem internet: mostra os últimos dados e avisa; no dia seguinte, sem as marcas de ontem', async () => {
  const { files } = await run();
  const off = await run({ files, online: false });
  assert.match(off.text, /2 de 5/);
  assert.match(off.text, /sem conexão/i);
  const tapped = await run({ files, online: false, action: { id: 'rotina|1|t3' } });
  assert.match(tapped.text, /não marcou/i);
  files.set('/d/organizer-widget.json', JSON.stringify({ day: day(-1), state: STATE() }));
  assert.match((await run({ files, online: false })).text, /0 de 5/);
  assert.match((await run({ online: false })).text, /sem conexão/i);
});

test('sem chave ou desconectado: pede para conectar e esquece os dados guardados', async () => {
  assert.match((await run({ key: null })).text, /conect/i);
  const { files } = await run();
  const gone = await run({ files, status: 404 });
  assert.match(gone.text, /conect/i);
  assert.equal(files.size, 0);
});

test('parâmetro vazio ou errado: vazio é Rotina, errado explica as opções', async () => {
  assert.match((await run({ param: null })).text, /Rotina/i);
  assert.match((await run({ param: 'treino' })).text, /rotina, agua ou agenda/);
});
