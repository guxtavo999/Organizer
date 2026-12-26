import { getLastTab, setLastTab, onLocalChange } from './storage.js';
import { createRestTimer } from './rest.js';
import { cloud } from './cloud.js';
import rotina from './tabs/rotina.js';
import agua from './tabs/agua.js';
import agenda from './tabs/agenda.js';
import academia from './tabs/academia.js';
import gymcalc from './tabs/gymcalc.js';

// Único lugar para registrar abas. Ordem = ordem na barra inferior.
const TABS = [rotina, agua, agenda, academia, gymcalc];

const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');
const rest = createRestTimer(document.getElementById('rest-bar')); // continua valendo ao trocar de aba
let cleanup = null;
let current = null;

function show(id) {
  const tab = TABS.find(t => t.id === id) ?? TABS[0];
  if (current === tab.id) return;
  if (typeof cleanup === 'function') cleanup();
  view.replaceChildren();
  window.scrollTo(0, 0);
  cleanup = tab.mount(view, { rest }) ?? null;
  current = tab.id;
  setLastTab(tab.id);
  for (const btn of tabbar.children) {
    const active = btn.dataset.tab === tab.id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-current', active ? 'page' : 'false');
  }
}

for (const tab of TABS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.tab = tab.id;
  btn.innerHTML = `${tab.icon}<span>${tab.label}</span>`;
  btn.addEventListener('click', () => show(tab.id));
  tabbar.append(btn);
}

// Aviso da Agenda tocado com o app fechado: abre em ./?aba=agenda.
const asked = new URLSearchParams(location.search).get('aba');
if (asked) history.replaceState(null, '', './');
show(asked ?? getLastTab());

// Widgets e avisos: envia logo após cada mudança e busca o que foi marcado no widget ao abrir ou voltar.
onLocalChange(cloud.schedule);
if (cloud.connected()) cloud.sync();
document.addEventListener('visibilitychange', () => { if (cloud.connected()) cloud.sync(); });
window.addEventListener('online', () => { if (cloud.connected()) cloud.sync(); });

if ('serviceWorker' in navigator) {
  // ... e com o app aberto, o sw.js manda uma mensagem.
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.tab) show(e.data.tab); });
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {});
}
