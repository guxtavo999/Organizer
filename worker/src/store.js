// Regras do que o servidor guarda de cada chave. Puro: recebe os dados antigos, devolve os novos.
// Marcação = { on, at }: vence a mais recente, e desmarcar também é guardado.
import { isValidItem } from '../../js/agenda.js';
import { isValidTask } from '../../js/routine.js';
import { isValidCup, isValidGoal, MAX_CUPS } from '../../js/water.js';
import { isAllowedEndpoint } from './push.js';
import { remindersFor, zonedTime } from './reminders.js';

export const DAY_MS = 86400000;
const KEEP_DAYS = 30;
const IDLE_DAYS = 90;
const KINDS = ['rotina', 'agua'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const isObject = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const dayAge = (day, now) => Math.floor(now / DAY_MS) - Math.floor(Date.parse(day + 'T00:00:00Z') / DAY_MS);
const okDay = (day, now, past) => DAY_RE.test(day) && dayAge(day, now) <= past && dayAge(day, now) >= -1;
const okId = id => typeof id === 'string' && id !== '' && id !== '__proto__' && id.length <= 64;
const okMark = m => isObject(m) && typeof m.on === 'boolean' && Number.isFinite(m.at);

function okTz(tz) {
  if (typeof tz !== 'string') return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

function okSubscription(sub) {
  return isObject(sub) && isAllowedEndpoint(sub.endpoint) && isObject(sub.keys)
    && /^[\w-]{87}$/.test(sub.keys.p256dh) && /^[\w-]{22}$/.test(sub.keys.auth);
}

// Junta marcações numa cópia nova; entradas ruins ou velhas são ignoradas.
function mergeMarks(base, extra, now) {
  const out = { rotina: {}, agua: {} };
  for (const source of [base, extra]) {
    for (const kind of KINDS) {
      if (!isObject(source?.[kind])) continue;
      for (const [day, ids] of Object.entries(source[kind])) {
        if (!okDay(day, now, KEEP_DAYS) || !isObject(ids)) continue;
        for (const [id, mark] of Object.entries(ids)) {
          if (!okId(id) || !okMark(mark)) continue;
          const at = Math.min(mark.at, now);
          const slot = (out[kind][day] ??= {});
          if (!slot[id] || at > slot[id].at) slot[id] = { on: mark.on, at };
        }
      }
    }
  }
  return out;
}

const alertsOn = data => data.alerts && data.subscription !== null && data.subscription.endpoint !== data.dead;

// Entram os avisos futuros e os que venceram sem ter saído ainda (o alarme pode estar tentando de novo).
function buildQueue(data, now) {
  if (!alertsOn(data)) return [];
  const waiting = new Set((data.queue ?? []).map(r => r.key));
  return data.agenda.flatMap(item => remindersFor(item, data.tz))
    .filter(r => !data.sent[r.key] && (r.at > now || waiting.has(r.key)))
    .sort((a, b) => a.at - b.at);
}

export function applySync(old, body, now) {
  if (!isObject(body)) return null;
  const { tasks, cups, goal, agenda, tz, alerts, subscription, marks } = body;
  if (!Array.isArray(tasks) || !tasks.every(isValidTask)) return null;
  if (!Array.isArray(cups) || cups.length > MAX_CUPS || !cups.every(isValidCup)) return null;
  if (!Array.isArray(agenda) || !agenda.every(isValidItem)) return null;
  if (!isValidGoal(goal) || !okTz(tz) || typeof alerts !== 'boolean') return null;
  if (subscription !== null && !okSubscription(subscription)) return null;

  const data = {
    tasks: tasks.map(({ id, time, text }) => ({ id, time, text })),
    cups: cups.map(({ id, ml }) => ({ id, ml })),
    goal,
    agenda: agenda.map(({ id, date, time, text }) => ({ id, date, time, text })),
    tz,
    alerts,
    subscription: subscription && { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
    dead: old?.dead ?? null,
    marks: mergeMarks(old?.marks, marks, now),
    queue: old?.queue ?? [],
    sent: Object.fromEntries(Object.entries(old?.sent ?? {}).filter(([, at]) => now - at < KEEP_DAYS * DAY_MS)),
    lastUse: now,
  };
  data.queue = buildQueue(data, now);
  return { data, reply: { marks: data.marks, alerts: alertsOn(data) } };
}

export function applyMark(data, body, now) {
  if (!isObject(body)) return null;
  const { day, kind, id, on, at } = body;
  if (!KINDS.includes(kind) || typeof day !== 'string' || !okDay(day, now, 2) || !okMark({ on, at })) return null;
  const list = kind === 'rotina' ? data.tasks : data.cups;
  if (!list.some(x => x.id === id)) return null;
  return { ...data, marks: mergeMarks(data.marks, { [kind]: { [day]: { [id]: { on, at } } } }, now), lastUse: now };
}

export function stateFor(data, day) {
  const on = kind => Object.fromEntries(Object.entries(data.marks[kind][day] ?? {}).filter(([, m]) => m.on).map(([id]) => [id, true]));
  return { tasks: data.tasks, cups: data.cups, goal: data.goal, agenda: data.agenda, marks: { rotina: on('rotina'), agua: on('agua') } };
}

export const dueReminders = (data, now) => data.queue.filter(r => r.at <= now);

export function markSent(data, key, now) {
  return { ...data, queue: data.queue.filter(r => r.key !== key), sent: { ...data.sent, [key]: now } };
}

function expiresAt(data) {
  const last = data.agenda.map(i => zonedTime(i.date, i.time, data.tz));
  return Math.max(data.lastUse, ...last) + IDLE_DAYS * DAY_MS;
}

export const expired = (data, now) => now >= expiresAt(data);
export const nextAlarm = data => Math.min(expiresAt(data), ...data.queue.map(r => r.at));
