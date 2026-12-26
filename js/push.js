// Alarme do descanso com o app em segundo plano: Web Push (iOS 16.4+, só app instalado na Tela de Início).
// O servidor (worker/) manda o push quando o descanso acaba; o service worker (sw.js) mostra a notificação.
import { PUSH_URL, VAPID_PUBLIC } from './config.js';

export function urlBase64ToUint8Array(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob(b64);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

export function pushSupported() {
  return Boolean(PUSH_URL) && typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
}

async function rawSubscription() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

// Inscrição no formato que o servidor dos avisos usa: { endpoint, keys: { p256dh, auth } }, ou null.
export async function currentSubscription() {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return null;
    const sub = (await rawSubscription())?.toJSON();
    if (!sub?.keys) return null;
    const clean = k => k.replace(/=+$/, '');
    return { endpoint: sub.endpoint, keys: { p256dh: clean(sub.keys.p256dh), auth: clean(sub.keys.auth) } };
  } catch {
    return null;
  }
}

// true quando a permissão já foi dada e este aparelho já está inscrito.
export async function alarmEnabled() {
  try {
    return pushSupported() && Notification.permission === 'granted' && (await rawSubscription()) !== null;
  } catch {
    return false;
  }
}

// Precisa ser chamada num toque do usuário (regra do iOS para pedir permissão).
// `renew` troca a inscrição por uma nova, para quando o servidor avisou que a atual não existe mais.
export async function enableAlarm(renew = false) {
  if (!pushSupported()) return 'sem-suporte';
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'negado';
    const reg = await navigator.serviceWorker.ready;
    if (renew) await (await reg.pushManager.getSubscription())?.unsubscribe();
    const sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC) }));
    return sub ? 'ok' : 'erro';
  } catch {
    return 'erro';
  }
}

async function post(path, body) {
  const res = await fetch(PUSH_URL + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
  });
  return res.ok;
}

// Pede ao servidor um aviso daqui a `seconds`. false = sem alarme (o timer na tela continua valendo).
export async function scheduleRest(seconds) {
  try {
    if (!(await alarmEnabled())) return false;
    const sub = await rawSubscription();
    return await post('/schedule', { subscription: { endpoint: sub.endpoint }, seconds });
  } catch {
    return false;
  }
}

export async function cancelRest() {
  try {
    const sub = pushSupported() ? await rawSubscription() : null;
    if (sub) await post('/cancel', { endpoint: sub.endpoint });
  } catch { /* sem rede: o aviso pode chegar à toa, sem prejuízo */ }
}
