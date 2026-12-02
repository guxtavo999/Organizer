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

async function currentSubscription() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

// true quando a permissão já foi dada e este aparelho já está inscrito.
export async function alarmEnabled() {
  try {
    return pushSupported() && Notification.permission === 'granted' && (await currentSubscription()) !== null;
  } catch {
    return false;
  }
}

// Precisa ser chamada num toque do usuário (regra do iOS para pedir permissão).
export async function enableAlarm() {
  if (!pushSupported()) return 'sem-suporte';
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'negado';
    const reg = await navigator.serviceWorker.ready;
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
    const sub = await currentSubscription();
    return await post('/schedule', { subscription: { endpoint: sub.endpoint }, seconds });
  } catch {
    return false;
  }
}

export async function cancelRest() {
  try {
    const sub = pushSupported() ? await currentSubscription() : null;
    if (sub) await post('/cancel', { endpoint: sub.endpoint });
  } catch { /* sem rede: o aviso pode chegar à toa, sem prejuízo */ }
}
