// Conversa com o servidor dos widgets e dos avisos da Agenda (worker/).
// O aparelho grava primeiro (storage.js); aqui só se envia o que mudou e se recebe o que foi marcado no widget.
// Nada sai do aparelho antes de connect() ou setAlerts(true).
import { PUSH_URL } from './config.js';
import { todayKey } from './date.js';
import { currentSubscription } from './push.js';
import {
  loadRoutineTasks, loadCups, loadGoal, loadAgenda, loadRoutineDay, loadDay,
  loadCloudKey, saveCloudKey, loadAlertsOn, saveAlertsOn, loadDeadEndpoint, saveDeadEndpoint, clearCloud,
  loadPending, savePending, recordMarks, applyRemoteMarks,
} from './storage.js';

const SEND_DELAY_MS = 800;
const KEEP_MS = 30 * 86400000;
const TIMEOUT_MS = 20000;
const KEEPALIVE_MAX = 60000; // o navegador recusa keepalive acima de 64 KB

function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Tira da lista o que já foi enviado (mesmo horário) e o que passou de 30 dias.
function prune(pending, sent, now) {
  const out = {};
  for (const [kind, days] of Object.entries(pending)) {
    for (const [day, ids] of Object.entries(days)) {
      for (const [id, mark] of Object.entries(ids)) {
        if (sent?.[kind]?.[day]?.[id]?.at === mark.at || now - mark.at > KEEP_MS) continue;
        ((out[kind] ??= {})[day] ??= {})[id] = mark;
      }
    }
  }
  return out;
}

export function createCloud({ store, fetch: send, now = Date.now, getSubscription, onMarks }) {
  let running = null;
  let again = false;
  let closing = false; // desconectando: um envio agora recriaria os dados no servidor
  let timer = null;

  const connected = () => Boolean(loadCloudKey(store));

  async function post(path, body) {
    const text = JSON.stringify(body);
    return send(PUSH_URL + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + loadCloudKey(store) },
      body: text,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      keepalive: text.length < KEEPALIVE_MAX,
    });
  }

  function connect() {
    const existing = loadCloudKey(store);
    if (existing) return existing;
    const key = newKey();
    if (!saveCloudKey(key, store)) return null;
    const day = todayKey();
    recordMarks('rotina', day, {}, loadRoutineDay(day, store), now(), store);
    recordMarks('agua', day, {}, loadDay(day, store), now(), store);
    return key;
  }

  async function syncOnce() {
    const key = loadCloudKey(store);
    if (!key) return 'desconectado';
    savePending(prune(loadPending(store), null, now()), store);
    const sent = loadPending(store);
    const alerts = loadAlertsOn(store);
    const subscription = await getSubscription();
    let res;
    let reply;
    try {
      res = await post('/sync', {
        tasks: loadRoutineTasks(store),
        cups: loadCups(store),
        goal: loadGoal(store),
        agenda: loadAgenda(store),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        alerts,
        subscription,
        marks: sent,
      });
      if (!res.ok) return 'erro';
      reply = await res.json();
    } catch {
      return 'sem-internet';
    }
    if (loadCloudKey(store) !== key) return 'desconectado';
    savePending(prune(loadPending(store), sent, now()), store);
    if (alerts && reply.alerts === false && subscription) {
      // O servidor descobriu que esta inscrição não existe mais: a Agenda volta a mostrar "Ativar avisos".
      saveAlertsOn(false, store);
      saveDeadEndpoint(subscription.endpoint, store);
    }
    if (applyRemoteMarks(reply.marks, store)) onMarks();
    return 'ok';
  }

  // Um envio por vez. Pedido durante um envio vira mais uma rodada, para levar o que mudou no meio.
  function sync() {
    clearTimeout(timer);
    if (closing) return Promise.resolve('desconectado');
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      let result;
      do {
        again = false;
        result = await syncOnce();
      } while (again);
      return result;
    })().finally(() => { running = null; });
    return running;
  }

  function schedule() {
    if (!connected() || closing) return;
    clearTimeout(timer);
    timer = setTimeout(sync, SEND_DELAY_MS);
  }

  // Só esquece a chave depois que o servidor confirmou que apagou: sem ela não daria mais para apagar.
  async function disconnect() {
    clearTimeout(timer);
    closing = true;
    try {
      if (running) await running;
      if (!connected()) return 'ok';
      if (!(await post('/disconnect', {})).ok) return 'erro';
      clearCloud(store);
      return 'ok';
    } catch {
      return 'sem-internet';
    } finally {
      closing = false;
    }
  }

  function setAlerts(on) {
    if (on && !connect()) return false;
    if (on) saveDeadEndpoint('', store);
    return saveAlertsOn(on, store);
  }

  const alertsActive = async () => connected() && loadAlertsOn(store) && (await getSubscription()) !== null;

  return {
    connected, connect, sync, schedule, disconnect, setAlerts, alertsActive,
    needsNewSubscription: () => Boolean(loadDeadEndpoint(store)),
  };
}

// Aba aberta ouve este evento para redesenhar quando chega marcação do widget.
export const MARKS_EVENT = 'organizer:marcas';

export const cloud = createCloud({
  fetch: (...args) => globalThis.fetch(...args),
  getSubscription: currentSubscription,
  onMarks: () => window.dispatchEvent(new Event(MARKS_EVENT)),
});
