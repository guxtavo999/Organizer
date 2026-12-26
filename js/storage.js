import { DEFAULT_TASKS, isValidTask } from './routine.js';
import { isValidItem } from './agenda.js';
import { isValidExercise } from './gym.js';
import { DEFAULT_CUPS, DEFAULT_GOAL_ML, isValidCup, isValidGoal } from './water.js';

const PREFIX = 'app-pessoal:'; // a origem <usuario>.github.io é compartilhada com outros projetos

function defaultStore() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function read(key, store) {
  try { return (store ?? defaultStore())?.getItem(PREFIX + key) ?? null; } catch { return null; }
}

function write(key, value, store) {
  try {
    const s = store ?? defaultStore();
    if (!s) return false;
    s.setItem(PREFIX + key, value);
    return true;
  } catch {
    return false;
  }
}

function remove(key, store) {
  try { (store ?? defaultStore())?.removeItem(PREFIX + key); } catch { /* sem armazenamento */ }
}

// ---------- Widgets e avisos (js/cloud.js) ----------
// 'nuvem:pendentes' = marcações ainda não enviadas: { rotina|agua: { dia: { id: { on, at } } } }.
// Só existe enquanto há uma chave ('nuvem:chave'); sem ela o app funciona como se nada disto existisse.
const listeners = new Set();

// Chamado depois de cada gravação que interessa aos widgets. Devolve a função que cancela.
export function onLocalChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function changed(ok) {
  if (ok) for (const fn of listeners) fn();
  return ok;
}

export const loadCloudKey = store => read('nuvem:chave', store);
export const saveCloudKey = (key, store) => write('nuvem:chave', key, store);
export const loadAlertsOn = store => read('nuvem:avisos', store) === '1';
export const saveAlertsOn = (on, store) => write('nuvem:avisos', on ? '1' : '0', store);
export const loadDeadEndpoint = store => read('nuvem:inscricao-morta', store);
export const saveDeadEndpoint = (endpoint, store) => write('nuvem:inscricao-morta', endpoint, store);

export function clearCloud(store) {
  for (const key of ['chave', 'avisos', 'inscricao-morta', 'pendentes']) remove('nuvem:' + key, store);
}

export function loadPending(store) {
  try {
    const data = JSON.parse(read('nuvem:pendentes', store));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch { /* dado corrompido */ }
  return {};
}

export const savePending = (pending, store) => write('nuvem:pendentes', JSON.stringify(pending), store);

// Registra o que mudou entre as marcações antigas e as novas de um dia.
export function recordMarks(kind, day, before, after, at, store) {
  if (!loadCloudKey(store)) return;
  const pending = loadPending(store);
  const ids = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(id => (before[id] === true) !== (after[id] === true));
  if (ids.length === 0) return;
  const slot = ((pending[kind] ??= {})[day] ??= {});
  for (const id of ids) slot[id] = { on: after[id] === true, at };
  savePending(pending, store);
}

function saveMarks(kind, day, before, after, store) {
  const ok = write(`${kind}:${day}`, JSON.stringify(after), store);
  if (ok) recordMarks(kind, day, before, after, Date.now(), store);
  return changed(ok);
}

// Marcações vindas do servidor: grava sem registrar como pendente. Devolve true se algo mudou.
export function applyRemoteMarks(marks, store) {
  const pending = loadPending(store);
  let any = false;
  for (const [kind, load] of [['rotina', loadRoutineDay], ['agua', loadDay]]) {
    for (const [day, ids] of Object.entries(marks?.[kind] ?? {})) {
      const local = load(day, store);
      const next = { ...local };
      for (const [id, { on, at }] of Object.entries(ids)) {
        if (pending[kind]?.[day]?.[id]?.at > at) continue; // a daqui é mais nova e ainda vai subir
        if (on) next[id] = true; else delete next[id];
      }
      if (Object.keys(next).length === Object.keys(local).length && Object.keys(next).every(id => local[id])) continue;
      if (write(`${kind}:${day}`, JSON.stringify(next), store)) any = true;
    }
  }
  return any;
}

// Água: marcações do dia por id do copo ({ id: true }).
// Formato antigo (lista de 6 true/false por posição) é convertido para os ids c1..c6.
export function loadDay(key, store) {
  const marks = {};
  try {
    const data = JSON.parse(read('agua:' + key, store));
    if (Array.isArray(data)) {
      if (data.length === DEFAULT_CUPS.length) {
        data.forEach((v, i) => { if (v === true) marks[DEFAULT_CUPS[i].id] = true; });
      }
    } else if (data && typeof data === 'object') {
      for (const [id, v] of Object.entries(data)) if (id !== '' && v === true) marks[id] = true;
    }
  } catch { /* dado corrompido */ }
  return marks;
}

export function saveDay(key, marks, store) {
  const clean = {};
  for (const [id, v] of Object.entries(marks)) if (id !== '' && v === true) clean[id] = true;
  return saveMarks('agua', key, loadDay(key, store), clean, store);
}

// Lista de copos da Água, editável pelo app. Sem nada salvo (ou dado ruim) = lista padrão.
const cleanCup = ({ id, ml }) => ({ id, ml });

export function loadCups(store) {
  try {
    const data = JSON.parse(read('agua:copos', store));
    if (Array.isArray(data)) {
      const cups = data.filter(isValidCup).map(cleanCup);
      if (cups.length > 0) return cups;
    }
  } catch { /* dado corrompido */ }
  return DEFAULT_CUPS.map(cleanCup);
}

export function saveCups(cups, store) {
  return changed(write('agua:copos', JSON.stringify(cups.filter(isValidCup).map(cleanCup)), store));
}

// Meta diária da Água em ml. Sem nada salvo (ou dado ruim) = 4 L.
export function loadGoal(store) {
  try {
    const ml = JSON.parse(read('agua:meta', store));
    if (isValidGoal(ml)) return ml;
  } catch { /* dado corrompido */ }
  return DEFAULT_GOAL_ML;
}

export function saveGoal(ml, store) {
  if (!isValidGoal(ml)) return false;
  return changed(write('agua:meta', JSON.stringify(ml), store));
}

// Rotina: marcações guardadas por id da tarefa ({ id: true }), não por posição.
// Ids de tarefas que não existem mais são ignorados na tela; aqui só se filtra o formato.
const ID_OK = id => typeof id === 'string' && id !== '';

export function loadRoutineDay(key, store) {
  const marks = {};
  try {
    const data = JSON.parse(read('rotina:' + key, store));
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [id, v] of Object.entries(data)) if (ID_OK(id) && v === true) marks[id] = true;
    }
  } catch { /* dado corrompido */ }
  return marks;
}

export function saveRoutineDay(key, marks, store) {
  const clean = {};
  for (const [id, v] of Object.entries(marks)) if (ID_OK(id) && v === true) clean[id] = true;
  return saveMarks('rotina', key, loadRoutineDay(key, store), clean, store);
}

// Lista de tarefas da Rotina, editável pelo app. Sem nada salvo = lista padrão.
const cleanTask = ({ id, time, text }) => ({ id, time, text });
const defaults = () => DEFAULT_TASKS.map(cleanTask);

export function loadRoutineTasks(store) {
  const raw = read('rotina:tarefas', store);
  if (raw === null) return defaults();
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data)) return data.filter(isValidTask).map(cleanTask);
  } catch { /* dado corrompido */ }
  return defaults();
}

export function saveRoutineTasks(tasks, store) {
  return changed(write('rotina:tarefas', JSON.stringify(tasks.filter(isValidTask).map(cleanTask)), store));
}

// Agenda: lista única de compromissos; itens inválidos são descartados um a um.
const cleanItem = ({ id, date, time, text }) => ({ id, date, time, text });

export function loadAgenda(store) {
  try {
    const data = JSON.parse(read('agenda', store));
    if (Array.isArray(data)) return data.filter(isValidItem).map(cleanItem);
  } catch { /* dado corrompido */ }
  return [];
}

export function saveAgenda(items, store) {
  return changed(write('agenda', JSON.stringify(items.filter(isValidItem).map(cleanItem)), store));
}

// Academia: exercícios por dia da semana ('0'..'6' = Date.getDay()); itens inválidos são descartados um a um.
const cleanExercise = ({ id, name, desc, sets, reps, rest }) => ({ id, name, desc, sets, reps, rest });
const DAY_KEYS = ['0', '1', '2', '3', '4', '5', '6'];

export function loadGym(store) {
  const gym = Object.fromEntries(DAY_KEYS.map(k => [k, []]));
  try {
    const data = JSON.parse(read('academia', store));
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const k of DAY_KEYS) {
        if (Array.isArray(data[k])) gym[k] = data[k].filter(isValidExercise).map(cleanExercise);
      }
    }
  } catch { /* dado corrompido */ }
  return gym;
}

export function saveGym(gym, store) {
  const clean = {};
  for (const k of DAY_KEYS) clean[k] = Array.isArray(gym[k]) ? gym[k].filter(isValidExercise).map(cleanExercise) : [];
  return write('academia', JSON.stringify(clean), store);
}

// Academia: exercícios marcados como feitos no dia (zera sozinho, pois a chave tem a data).
export function loadGymDone(key, store) {
  const marks = {};
  try {
    const data = JSON.parse(read('academia-feito:' + key, store));
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const [id, v] of Object.entries(data)) if (ID_OK(id) && v === true) marks[id] = true;
    }
  } catch { /* dado corrompido */ }
  return marks;
}

export function saveGymDone(key, marks, store) {
  const clean = {};
  for (const [id, v] of Object.entries(marks)) if (ID_OK(id) && v === true) clean[id] = true;
  return write('academia-feito:' + key, JSON.stringify(clean), store);
}

// Academia: descanso em andamento { id, endAt (ms), total (s) }, para sobreviver a fechar o app.
export function loadRest(store) {
  try {
    const r = JSON.parse(read('academia-descanso', store));
    if (r && typeof r.id === 'string' && Number.isFinite(r.endAt) && Number.isInteger(r.total) && r.total > 0) {
      return { id: r.id, endAt: r.endAt, total: r.total };
    }
  } catch { /* dado corrompido */ }
  return null;
}

export function saveRest(rest, store) {
  return write('academia-descanso', JSON.stringify(rest ?? null), store);
}

export function getLastTab(store) {
  return read('ultimaAba', store);
}

export function setLastTab(id, store) {
  write('ultimaAba', id, store);
}
