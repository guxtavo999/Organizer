// Fotos da Academia: reduzidas no aparelho e guardadas em IndexedDB (o localStorage não aguenta fotos de iPhone).
// Nenhuma função lança: erro = false/null, e o app segue sem a foto.

const DB_NAME = 'app-pessoal';
const STORE = 'fotos';
export const MAX_SIDE = 800;

// Tamanho final mantendo a proporção; nunca amplia.
export function fitSize(w, h, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

// Foto qualquer (HEIC/JPEG/PNG que o navegador abre) → JPEG de até 800 px.
export async function shrinkImage(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { w, h } = fitSize(bmp.width, bmp.height);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    if (!blob) throw new Error('canvas vazio');
    return blob;
  } finally {
    bmp.close?.();
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB;
    if (!idb) return reject(new Error('sem IndexedDB'));
    const req = idb.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('bloqueado'));
  });
}

async function run(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function putPhoto(id, blob) {
  try { await run('readwrite', s => s.put(blob, id)); return true; } catch { return false; }
}

export async function getPhoto(id) {
  try { return (await run('readonly', s => s.get(id))) ?? null; } catch { return null; }
}

export async function deletePhoto(id) {
  try { await run('readwrite', s => s.delete(id)); } catch { /* sem foto, sem problema */ }
}

// Para o backup: aqui os erros sobem, para a tela poder avisar.
export async function readAllPhotos() {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const keys = tx.objectStore(STORE).getAllKeys();
      const blobs = tx.objectStore(STORE).getAll();
      tx.oncomplete = () => resolve(keys.result.map((id, i) => [id, blobs.result[i]]));
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Troca todas as fotos numa transação só: ou entram todas, ou ficam as antigas.
export async function replaceAllPhotos(entries) {
  await run('readwrite', s => {
    const req = s.clear();
    for (const [id, blob] of entries) s.put(blob, id);
    return req;
  });
}
