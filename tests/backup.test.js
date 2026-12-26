import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, parseBackup, restoreBackup, summarize, backupFileName, blobToDataUrl, dataUrlToBlob } from '../js/backup.js';
import { exportData, replaceData, saveAgenda, saveGym, saveGoal, saveRest, saveRoutineTasks, setLastTab, loadAgenda, loadGoal, loadRest, getLastTab } from '../js/storage.js';

const fake = ({ failOn } = {}) => {
  const m = new Map();
  let armed = true;
  return {
    m,
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (armed && k === failOn) { armed = false; throw new Error('QuotaExceeded'); }
      m.set(k, String(v));
    },
    removeItem: k => m.delete(k),
  };
};
const photoStore = (initial = {}, { failWrite = false } = {}) => {
  const box = { photos: new Map(Object.entries(initial)) };
  box.readAll = async () => [...box.photos];
  box.replaceAll = async entries => { if (failWrite) throw new Error('cheio'); box.photos = new Map(entries); };
  return box;
};
const NOW = new Date(2026, 11, 26, 10, 30);
const appt = { id: 'a1', date: '2026-12-30', time: '09:00', text: 'Dentista' };
const ex = { id: 'e1', name: 'Supino', desc: '', sets: 3, reps: 12, rest: 60 };

function filled() {
  const s = fake();
  saveAgenda([appt], s);
  saveGym({ 1: [ex] }, s);
  saveGoal(3000, s);
  saveRoutineTasks([{ id: 't1', time: '', text: 'Ler' }, { id: 't2', time: '08:00', text: 'Correr' }], s);
  return s;
}
const textOf = async (s, photos) => JSON.stringify((await buildBackup({ store: s, photos, now: NOW })).backup);

test('exportData leva só os dados deste app, sem o que é do aparelho', () => {
  const s = filled();
  s.setItem('outro-projeto:x', '1');
  setLastTab('agua', s);
  saveRest({ id: 'e1', endAt: 1, total: 60 }, s);
  assert.deepEqual(Object.keys(exportData(s)).sort(), ['academia', 'agenda', 'agua:meta', 'rotina:tarefas']);
});

test('replaceData troca tudo, mas preserva outros projetos e o que é do aparelho', () => {
  const s = filled();
  s.setItem('outro-projeto:x', '1');
  setLastTab('agua', s);
  saveRest({ id: 'e1', endAt: 1, total: 60 }, s);
  assert.equal(replaceData({ 'agua:meta': '2000' }, s), true);
  assert.deepEqual(exportData(s), { 'agua:meta': '2000' });
  assert.equal(s.getItem('outro-projeto:x'), '1');
  assert.equal(getLastTab(s), 'agua');
  assert.equal(loadRest(s).id, 'e1');
});

test('replaceData sem espaço devolve false e deixa os dados como estavam', () => {
  const s = fake({ failOn: 'app-pessoal:rotina:tarefas' });
  s.m.set('app-pessoal:agua:meta', '3000');
  assert.equal(replaceData({ 'agua:meta': '2000', 'rotina:tarefas': '[]' }, s), false);
  assert.deepEqual(exportData(s), { 'agua:meta': '3000' });
});

test('foto vai para texto e volta byte a byte', async () => {
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 256);
  const back = dataUrlToBlob(await blobToDataUrl(new Blob([bytes], { type: 'image/jpeg' })));
  assert.equal(back.type, 'image/jpeg');
  assert.deepEqual(new Uint8Array(await back.arrayBuffer()), bytes);
});

test('backup criado num aparelho restaura dados e fotos em outro vazio', async () => {
  const text = await textOf(filled(), photoStore({ e1: new Blob(['foto'], { type: 'image/jpeg' }) }));
  const parsed = parseBackup(text);
  assert.equal(parsed.error, undefined);
  const s = fake();
  const photos = photoStore();
  assert.equal(await restoreBackup(parsed.backup, { store: s, photos }), true);
  assert.deepEqual(exportData(s), exportData(filled()));
  assert.equal(await photos.photos.get('e1').text(), 'foto');
});

test('restaurar substitui dados e fotos que já existiam', async () => {
  const { backup } = parseBackup(await textOf(filled(), photoStore()));
  const s = fake();
  saveAgenda([{ ...appt, id: 'velho' }], s);
  const photos = photoStore({ velha: new Blob(['x']) });
  await restoreBackup(backup, { store: s, photos });
  assert.deepEqual(loadAgenda(s), [appt]);
  assert.equal(photos.photos.size, 0);
});

test('se as fotos não couberem, nada muda', async () => {
  const { backup } = parseBackup(await textOf(filled(), photoStore({ e1: new Blob(['f'], { type: 'image/jpeg' }) })));
  const s = fake();
  saveGoal(2000, s);
  const before = exportData(s);
  assert.equal(await restoreBackup(backup, { store: s, photos: photoStore({}, { failWrite: true }) }), false);
  assert.deepEqual(exportData(s), before);
});

test('foto ilegível é contada e não impede o backup das outras', async () => {
  const bad = { type: 'image/jpeg', arrayBuffer: async () => { throw new Error('ilegível'); } };
  const r = await buildBackup({ store: filled(), photos: photoStore({ ruim: bad, e1: new Blob(['f'], { type: 'image/jpeg' }) }), now: NOW });
  assert.equal(r.missingPhotos, 1);
  assert.deepEqual(Object.keys(r.backup.photos), ['e1']);
});

test('sem acesso às fotos, o backup sai sem elas e ao restaurar as existentes ficam', async () => {
  const broken = { readAll: async () => { throw new Error('sem IndexedDB'); } };
  const r = await buildBackup({ store: filled(), photos: broken, now: NOW });
  assert.equal(r.backup.photos, null);
  const { backup } = parseBackup(JSON.stringify(r.backup));
  const photos = photoStore({ minha: new Blob(['x']) });
  assert.equal(await restoreBackup(backup, { store: fake(), photos }), true);
  assert.ok(photos.photos.has('minha'));
});

test('arquivo que não é backup é recusado', () => {
  const ok = { app: 'organizer', version: 1, createdAt: '2026-12-26T13:30:00.000Z', data: {}, photos: {} };
  assert.equal(parseBackup(JSON.stringify(ok)).error, undefined);
  const bad = [
    '', '{{', 'null', '[]', '{}',
    JSON.stringify({ ...ok, app: 'outro' }),
    JSON.stringify({ ...ok, data: null }),
    JSON.stringify({ ...ok, data: { agenda: 5 } }),
    JSON.stringify({ ...ok, data: { agenda: '{{' } }),
    JSON.stringify({ ...ok, createdAt: 'ontem' }),
    JSON.stringify({ ...ok, photos: { a: 'https://x' } }),
    JSON.stringify({ ...ok, photos: { a: 'data:text/html;base64,AAAA' } }),
    JSON.stringify({ ...ok, photos: { a: 'data:image/jpeg;base64,A' } }),
  ];
  for (const text of bad) assert.match(parseBackup(text).error ?? 'ACEITO', /não é um backup/, text);
});

test('id com HTML dentro do arquivo é recusado', () => {
  const data = { 'agua:copos': JSON.stringify([{ id: '"><img src=x onerror=alert(1)>', ml: 500 }]) };
  const text = JSON.stringify({ app: 'organizer', version: 1, createdAt: '2026-12-26T13:30:00.000Z', data, photos: {} });
  assert.match(parseBackup(text).error, /não é um backup/);
});

test('backup de uma versão mais nova pede para atualizar o app', () => {
  assert.match(parseBackup(JSON.stringify({ app: 'organizer', version: 2 })).error, /versão mais nova/);
});

test('chaves do aparelho dentro do arquivo são ignoradas ao restaurar', async () => {
  const s = fake();
  setLastTab('agua', s);
  replaceData({ ultimaAba: 'agenda' }, s);
  assert.equal(getLastTab(s), 'agua');
});

test('summarize conta o que há no backup', async () => {
  const { backup } = parseBackup(await textOf(filled(), photoStore({ e1: new Blob(['f'], { type: 'image/jpeg' }) })));
  assert.deepEqual(summarize(backup), { tasks: 2, appointments: 1, exercises: 1, photos: 1 });
  assert.equal(loadGoal({ getItem: k => backup.data[k.replace('app-pessoal:', '')] ?? null }), 3000);
});

test('nome do arquivo tem a data', () => {
  assert.equal(backupFileName(NOW), 'organizer-backup-2026-12-26.json');
});
