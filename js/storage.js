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
  return write('agua:' + key, JSON.stringify(clean), store);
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
  return write('agua:copos', JSON.stringify(cups.filter(isValidCup).map(cleanCup)), store);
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
  return write('agua:meta', JSON.stringify(ml), store);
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
  return write('rotina:' + key, JSON.stringify(clean), store);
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
  return write('rotina:tarefas', JSON.stringify(tasks.filter(isValidTask).map(cleanTask)), store);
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
  return write('agenda', JSON.stringify(items.filter(isValidItem).map(cleanItem)), store);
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

// Backup: tudo que é do usuário, no formato bruto { chave sem prefixo: JSON em texto }.
// Fica de fora o que só faz sentido neste aparelho. Chaves novas entram no backup sozinhas.
const DEVICE_KEYS = new Set(['ultimaAba', 'academia-descanso', 'backup-ultimo']);

function isJson(text) {
  try { JSON.parse(text); return true; } catch { return false; }
}

// Lança se o armazenamento estiver bloqueado: um backup vazio em silêncio seria pior que um erro.
export function exportData(store) {
  const s = store ?? globalThis.localStorage;
  const data = {};
  for (let i = 0; i < s.length; i++) {
    const full = s.key(i);
    if (!full.startsWith(PREFIX)) continue;
    const key = full.slice(PREFIX.length);
    const value = s.getItem(full);
    if (!DEVICE_KEYS.has(key) && isJson(value)) data[key] = value; // dado corrompido o app já ignora
  }
  return data;
}

// Troca todos os dados pelos de `data`. Se não couber, volta ao que era e devolve false.
export function replaceData(data, store) {
  const s = store ?? defaultStore();
  const put = entries => {
    const old = [];
    for (let i = 0; i < s.length; i++) {
      const full = s.key(i);
      if (full.startsWith(PREFIX) && !DEVICE_KEYS.has(full.slice(PREFIX.length))) old.push(full);
    }
    for (const full of old) s.removeItem(full);
    for (const [key, value] of Object.entries(entries)) if (!DEVICE_KEYS.has(key)) s.setItem(PREFIX + key, value);
  };
  let before;
  try {
    before = exportData(s);
    put(data);
    return true;
  } catch {
    try { if (before) put(before); } catch { /* sem armazenamento */ }
    return false;
  }
}

// Dia (AAAA-MM-DD) do último backup feito neste aparelho, ou null.
export function loadLastBackup(store) {
  const day = read('backup-ultimo', store);
  return /^\d{4}-\d{2}-\d{2}$/.test(day ?? '') ? day : null;
}

export function saveLastBackup(day, store) {
  return write('backup-ultimo', day, store);
}
