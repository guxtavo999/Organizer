// Timer de descanso da Academia. Vive fora das abas: a faixa, a contagem e o bipe continuam ao trocar de aba.
import { formatClock, restRemaining } from './gym.js';
import { loadGym, loadRest, saveRest } from './storage.js';
import { scheduleRest, cancelRest } from './push.js';

const STALE_REST_MS = 10 * 60 * 1000; // descanso que acabou há mais que isso nem é mostrado ao reabrir

function h(tag, className) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

export function createRestTimer(bar) {
  let rest = loadRest();
  let ticker = null;
  let audio = null;
  let wakeLock = null;

  // Os nós são criados uma vez só: recriar o botão a cada tique poderia engolir um toque.
  const text = h('div', 'rest-text');
  const label = h('span', 'rest-label');
  const name = h('span', 'rest-name');
  const time = h('span', 'rest-time');
  const button = h('button', 'btn');
  button.type = 'button';
  text.append(label, name);
  bar.replaceChildren(text, time, button);

  // ---------- som, tela acesa ----------
  function unlockAudio() {
    try {
      audio ??= new (globalThis.AudioContext ?? globalThis.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
    } catch { /* sem áudio */ }
  }

  function beep() {
    try {
      if (!audio) return;
      for (let i = 0; i < 3; i++) {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = 880;
        gain.gain.value = 0.25;
        osc.connect(gain).connect(audio.destination);
        const t = audio.currentTime + i * 0.35;
        osc.start(t);
        osc.stop(t + 0.2);
      }
    } catch { /* sem áudio */ }
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* iOS não vibra */ }
  }

  async function keepAwake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener?.('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch { wakeLock = null; }
  }

  // ---------- contagem ----------
  const nameOf = id => Object.values(loadGym()).flat().find(e => e.id === id)?.name ?? '';

  function render() {
    bar.hidden = !rest;
    if (!rest) return;
    const left = restRemaining(rest.endAt, Date.now());
    const finished = left === 0;
    bar.classList.toggle('finished', finished);
    label.textContent = finished ? 'Descanso acabou' : 'Descanso';
    name.textContent = nameOf(rest.id);
    time.textContent = formatClock(left);
    button.textContent = finished ? 'OK' : 'Parar';
  }

  function stopTicker() { clearInterval(ticker); ticker = null; }

  function tick() {
    render();
    if (restRemaining(rest.endAt, Date.now()) > 0) return;
    stopTicker();
    keepAwake(false);
    if (Date.now() - rest.endAt < 3000) beep(); // só apita se acabou agora, não ao voltar ao app
  }

  function run() {
    stopTicker();
    ticker = setInterval(tick, 500);
    keepAwake(true);
  }

  function start(ex) {
    unlockAudio();
    rest = { id: ex.id, endAt: Date.now() + ex.rest * 1000, total: ex.rest };
    saveRest(rest);
    scheduleRest(ex.rest);
    render();
    run();
  }

  function clear() {
    rest = null;
    saveRest(null);
    stopTicker();
    keepAwake(false);
    render();
  }

  function stop() {
    cancelRest();
    clear();
  }

  // Ao abrir ou voltar ao app: o descanso pode ter acabado em segundo plano.
  function refresh() {
    if (document.visibilityState === 'hidden' || !rest) return;
    if (Date.now() - rest.endAt > STALE_REST_MS) return clear();
    if (ticker) tick(); else render();
    if (restRemaining(rest.endAt, Date.now()) > 0) run();
  }

  button.addEventListener('click', stop);
  bar.addEventListener('touchstart', () => {}, { passive: true }); // faz o :active funcionar no iOS
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('focus', refresh);

  render();
  refresh();

  return {
    start,
    stopFor(id) { if (rest?.id === id) stop(); },
  };
}
