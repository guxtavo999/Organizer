// Backup em um arquivo .json: os dados do localStorage e as fotos da Academia (como data URL).
import { todayKey } from './date.js';
import { exportData, replaceData, loadRoutineTasks, loadAgenda, loadGym } from './storage.js';
import { readAllPhotos, replaceAllPhotos } from './photos.js';

const APP = 'organizer';
const VERSION = 1; // aumente só se o formato mudar de um jeito que o app antigo não entenda
const PHOTO_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;
const ID_RE = /^[\w-]+$/; // ids que o app gera; qualquer outra coisa não veio dele
const NOT_BACKUP = 'Este arquivo não é um backup do Organizer.';
const idbPhotos = { readAll: readAllPhotos, replaceAll: replaceAllPhotos };

const isObject = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

export function backupFileName(now = new Date()) {
  return `organizer-backup-${todayKey(now)}.json`;
}

export async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let raw = '';
  // Em pedaços: espalhar a foto inteira nos argumentos estoura a pilha.
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(raw)}`;
}

export function dataUrlToBlob(url) {
  const match = PHOTO_RE.exec(url);
  if (!match) throw new Error('foto inválida');
  return new Blob([Uint8Array.from(atob(match[2]), c => c.charCodeAt(0))], { type: match[1] });
}

// → { backup, missingPhotos }. photos = null quando não deu para ler foto nenhuma:
// ao restaurar, isso significa "não mexa nas fotos", e não "não havia fotos".
export async function buildBackup({ store, photos = idbPhotos, now = new Date() } = {}) {
  const backup = { app: APP, version: VERSION, createdAt: now.toISOString(), data: exportData(store), photos: null };
  let missingPhotos = 0;
  let entries;
  try {
    entries = await photos.readAll();
  } catch {
    return { backup, missingPhotos };
  }
  backup.photos = {};
  for (const [id, blob] of entries) {
    try { backup.photos[id] = await blobToDataUrl(blob); } catch { missingPhotos++; }
  }
  return { backup, missingPhotos };
}

function hasOnlySafeIds(value) {
  if (!value || typeof value !== 'object') return true;
  if (typeof value.id === 'string' && !ID_RE.test(value.id)) return false;
  return Object.values(value).every(hasOnlySafeIds);
}

// Texto do arquivo → { backup } pronto para restaurar (fotos já como [id, Blob]) ou { error }.
export function parseBackup(text) {
  try {
    const raw = JSON.parse(text);
    if (raw?.app !== APP || !Number.isInteger(raw.version) || raw.version < 1) return { error: NOT_BACKUP };
    if (raw.version > VERSION) {
      return { error: 'Este backup foi feito numa versão mais nova do app. Feche e abra o app com internet para atualizar e tente de novo.' };
    }
    const createdAt = new Date(raw.createdAt);
    if (Number.isNaN(createdAt.getTime()) || !isObject(raw.data)) return { error: NOT_BACKUP };
    if (raw.photos !== null && !isObject(raw.photos)) return { error: NOT_BACKUP };
    for (const value of Object.values(raw.data)) {
      if (typeof value !== 'string' || !hasOnlySafeIds(JSON.parse(value))) return { error: NOT_BACKUP };
    }
    const photos = raw.photos && Object.entries(raw.photos).map(([id, url]) => [id, dataUrlToBlob(url)]);
    return { backup: { createdAt, data: raw.data, photos } };
  } catch {
    return { error: NOT_BACKUP };
  }
}

export function summarize({ data, photos }) {
  const store = { getItem: full => data[full.slice(full.indexOf(':') + 1)] ?? null };
  return {
    tasks: loadRoutineTasks(store).length,
    appointments: loadAgenda(store).length,
    exercises: Object.values(loadGym(store)).flat().length,
    photos: photos?.length ?? 0,
  };
}

// Substitui tudo. false = não coube ou falhou, e o que havia antes continua lá.
export async function restoreBackup(backup, { store, photos = idbPhotos } = {}) {
  let before;
  try { before = exportData(store); } catch { return false; }
  if (!replaceData(backup.data, store)) return false;
  if (backup.photos === null) return true;
  try {
    await photos.replaceAll(backup.photos);
    return true;
  } catch {
    replaceData(before, store);
    return false;
  }
}
