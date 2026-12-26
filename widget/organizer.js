// Organizer: widgets de Rotina, Água e Agenda para o Scriptable (1.8 ou mais novo).
// 1. Rode este script uma vez (▶) e cole a chave copiada no Organizer (Rotina › Widgets no iPhone).
// 2. Em cada widget: Script = este, When Interacting = Run Script, Parameter = rotina, agua ou agenda.
// A chave fica só no Keychain deste iPhone; nunca escreva a chave neste arquivo.

const SERVER = 'https://app-pessoal-push.app-pessoal-push.workers.dev';
const KEY_NAME = 'organizer-chave';
const KEY_RE = /^[\w-]{43}$/;
const REFRESH_MS = 15 * 60 * 1000;

// ---------- cores (as mesmas do app, claro e escuro) ----------
const tone = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const C = {
  bg: tone('#ffffff', '#141d2e'),
  text: tone('#0f1b2d', '#eaf0f8'),
  muted: tone('#5d6b80', '#93a1b5'),
  line: tone('#c3cedd', '#3a4a68'),
  water: tone('#2f8cff', '#4a9dff'),
  soft: tone('#e3efff', '#16294a'),
  late: tone('#d93b3b', '#ff6b6b'),
  near: tone('#b07d00', '#f2c230'),
  week: tone('#1f9d55', '#4cd08a'),
};

// ---------- regras (iguais às do app) ----------
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clock = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const liters = ml => String(Math.round(ml / 10) / 100).replace('.', ',');
const cupLabel = ml => (ml >= 1000 ? `${liters(ml)} L` : `${ml} ml`);

function daysUntil(date, now) {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

function dayLabel(date, now) {
  const n = daysUntil(date, now);
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  const [y, m, d] = date.split('-').map(Number);
  return `${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][new Date(y, m - 1, d).getDay()]} ${pad(d)}/${pad(m)}`;
}

function dayColor(date, now) {
  const n = daysUntil(date, now);
  return n === 0 ? C.late : n <= 3 ? C.near : n <= 7 ? C.week : C.muted;
}

const isLate = (task, done, now) => task.time !== '' && !done && clock(now) >= task.time;

function upcoming(items, now) {
  return items.filter(i => daysUntil(i.date, now) >= 0)
    .sort((a, b) => ((a.date + a.time) < (b.date + b.time) ? -1 : 1));
}

// Até `max` itens, na ordem do app: os pendentes têm preferência sobre os já marcados.
function pick(items, marks, max) {
  if (items.length <= max) return items;
  const chosen = new Set([...items.filter(i => !marks[i.id]), ...items.filter(i => marks[i.id])].slice(0, max));
  return items.filter(i => chosen.has(i));
}

// ---------- servidor e dados guardados ----------
const files = FileManager.local();
const cachePath = files.joinPath(files.documentsDirectory(), 'organizer-widget.json');

function readKey() {
  try { return Keychain.contains(KEY_NAME) ? Keychain.get(KEY_NAME) : null; } catch (e) { return null; }
}

function readCache(today) {
  try {
    if (!files.fileExists(cachePath)) return null;
    const { day, state } = JSON.parse(files.readString(cachePath));
    return day === today ? state : { ...state, marks: { rotina: {}, agua: {} } }; // virou o dia: começa zerado
  } catch (e) { return null; }
}

function writeCache(day, state) {
  try { files.writeString(cachePath, JSON.stringify({ day, state })); } catch (e) { /* segue sem guardar */ }
}

function clearCache() {
  try { if (files.fileExists(cachePath)) files.remove(cachePath); } catch (e) { /* nada a fazer */ }
}

async function post(path, body, key) {
  const request = new Request(SERVER + path);
  request.method = 'POST';
  request.headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };
  request.body = JSON.stringify(body);
  request.timeoutInterval = 8;
  const text = await request.loadString();
  const status = request.response.statusCode;
  return { status, data: status === 200 ? JSON.parse(text) : null };
}

// → { state, note } ou { problem }
async function load(action) {
  const now = new Date();
  const day = dayKey(now);
  const key = readKey();
  const cached = readCache(day);
  // Com o iPhone bloqueado o Keychain pode não abrir: havendo dados guardados, mostra os dados.
  if (!key) return cached ? { state: cached, note: 'sem conexão' } : { problem: 'Abra o Scriptable, toque em ▶ no script Organizer e cole a chave para conectar.' };
  try {
    let res = null;
    if (action) {
      const [kind, on, ...id] = action.id.split('|');
      res = await post('/mark', { day, kind, id: id.join('|'), on: on === '1', at: now.getTime() }, key);
    }
    if (!res || res.status === 400) res = await post('/state', { day }, key); // 400 = item apagado no app
    if (res.status === 404 || res.status === 401) {
      clearCache();
      return { problem: 'Desconectado. Abra o Organizer e conecte de novo em Rotina › Widgets no iPhone.' };
    }
    if (res.status !== 200) throw new Error('HTTP ' + res.status);
    writeCache(day, res.data);
    return { state: res.data, note: '' };
  } catch (e) {
    const note = action ? 'sem conexão, não marcou' : 'sem conexão';
    return cached ? { state: cached, note } : { problem: 'Sem conexão. Os dados aparecem quando a internet voltar.' };
  }
}

// ---------- desenho ----------
function label(parent, text, size, color, weight = 'regularSystemFont') {
  const t = parent.addText(text);
  t.font = Font[weight](size);
  if (color) t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function tappable(stack, title, id) {
  try { stack.setAction(title, { id }); } catch (e) { /* tamanho ou versão sem toque: fica só a informação */ }
}

function header(w, title, value, note) {
  const row = w.addStack();
  row.centerAlignContent();
  if (title) {
    label(row, title, 14, C.text, 'boldSystemFont');
    row.addSpacer(6);
  }
  if (value) label(row, value, 13, C.water, 'semiboldSystemFont');
  row.addSpacer();
  w.addSpacer(note ? 2 : 6);
  if (note) {
    label(w, note, 10, C.late, 'semiboldSystemFont');
    w.addSpacer(2);
  }
}

function taskRow(parent, task, done, now, width) {
  const late = isLate(task, done, now);
  const row = parent.addStack();
  row.centerAlignContent();
  row.size = new Size(width, 22);
  const box = row.addStack();
  box.size = new Size(16, 16);
  box.cornerRadius = 5;
  box.borderWidth = 1.5;
  box.borderColor = done ? C.water : late ? C.late : C.line;
  box.centerAlignContent();
  if (done) {
    box.backgroundColor = C.water;
    label(box, '✓', 11, Color.white(), 'boldSystemFont');
  }
  row.addSpacer(7);
  label(row, (task.time ? task.time + ' ' : '') + task.text, 13, done ? C.muted : late ? C.late : C.text, 'mediumSystemFont');
  row.addSpacer();
  tappable(row, `${done ? 'Desmarcar' : 'Marcar'} ${task.text}`, `rotina|${done ? 0 : 1}|${task.id}`);
}

function drawRotina(w, state, family, now, note) {
  const { tasks } = state;
  const marks = state.marks.rotina;
  const done = tasks.filter(t => marks[t.id]).length;
  header(w, 'Rotina', tasks.length === 0 ? '' : done === tasks.length ? 'Tudo feito hoje' : `${done} de ${tasks.length}`, note);
  if (tasks.length === 0) return label(w, 'Nenhuma tarefa', 13, C.muted);

  const twoColumns = family === 'medium' && tasks.length > 4;
  const rows = family === 'large' || family === 'extraLarge' ? 12 : 4;
  const slots = twoColumns ? rows * 2 : rows;
  const width = family === 'small' ? 122 : twoColumns ? 141 : 290;
  const shown = pick(tasks, marks, tasks.length > slots ? slots - 1 : slots);
  const perColumn = twoColumns ? Math.ceil((shown.length + (shown.length < tasks.length ? 1 : 0)) / 2) : slots;

  const columns = w.addStack();
  columns.topAlignContent();
  let column = null;
  shown.forEach((task, i) => {
    if (i % perColumn === 0) {
      if (column) columns.addSpacer(8);
      column = columns.addStack();
      column.layoutVertically();
    }
    taskRow(column, task, marks[task.id] === true, now, width);
  });
  const hidden = tasks.length - shown.length;
  if (hidden > 0) label(column, `+${hidden} ${hidden === 1 ? 'tarefa' : 'tarefas'}`, 12, C.muted, 'mediumSystemFont');
}

const total = state => state.cups.reduce((sum, c) => sum + (state.marks.agua[c.id] ? c.ml : 0), 0);
const progress = state => `${liters(total(state))} / ${liters(state.goal)} L`;

function drawAgua(w, state, family, now, note) {
  const marks = state.marks.agua;
  header(w, family === 'small' ? '' : 'Água', progress(state), note);
  const small = family === 'small';
  const big = family === 'large' || family === 'extraLarge';
  const cups = small ? pick(state.cups, marks, 6) : state.cups;
  const n = cups.length;
  const perRow = small ? 2 : big ? (n <= 6 ? 2 : 4) : n <= 5 ? n : n <= 10 ? Math.ceil(n / 2) : 7;
  const rows = Math.ceil(n / perRow);
  const gap = 6;
  const width = Math.floor(((small ? 122 : 290) - gap * (perRow - 1)) / perRow);
  const height = Math.min(big ? 72 : 44, Math.floor(((big ? 280 : 88) - gap * (rows - 1)) / rows));
  for (let r = 0; r < rows; r++) {
    if (r > 0) w.addSpacer(gap);
    const row = w.addStack();
    cups.slice(r * perRow, (r + 1) * perRow).forEach((cup, i) => {
      if (i > 0) row.addSpacer(gap);
      const on = marks[cup.id] === true;
      const cell = row.addStack();
      cell.size = new Size(width, height);
      cell.cornerRadius = Math.min(12, height / 3);
      cell.backgroundColor = on ? C.water : C.soft;
      cell.centerAlignContent();
      label(cell, cupLabel(cup.ml), width < 50 ? 10 : 13, on ? Color.white() : C.water, 'semiboldSystemFont');
      tappable(cell, `${on ? 'Desmarcar' : 'Marcar'} ${cupLabel(cup.ml)}`, `agua|${on ? 0 : 1}|${cup.id}`);
    });
  }
}

function drawAgenda(w, state, family, now, note) {
  header(w, 'Agenda', '', note);
  const items = upcoming(state.agenda, now);
  if (items.length === 0) return label(w, 'Nenhum compromisso', 13, C.muted);
  const small = family === 'small';
  const max = small ? 2 : family === 'medium' ? 4 : 11;
  const shown = items.slice(0, items.length > max && !small ? max - 1 : max);
  for (const item of shown) {
    const when = `${dayLabel(item.date, now)} ${item.time}`;
    const text = item.text.replace(/\s+/g, ' ');
    const row = w.addStack();
    if (small) {
      row.layoutVertically();
      label(row, when, 12, dayColor(item.date, now), 'boldSystemFont');
      label(row, text, 13, C.text, 'mediumSystemFont');
    } else {
      row.centerAlignContent();
      const left = row.addStack();
      left.size = new Size(98, 20);
      left.centerAlignContent();
      label(left, when, 13, dayColor(item.date, now), 'boldSystemFont');
      left.addSpacer();
      row.addSpacer(8);
      label(row, text, 14, C.text, 'mediumSystemFont');
      row.addSpacer();
    }
    w.addSpacer(small ? 6 : 3);
  }
  if (!small && shown.length < items.length) label(w, `+${items.length - shown.length} compromissos`, 12, C.muted, 'mediumSystemFont');
}

// Tela de bloqueio: o iOS tira as cores, então só texto. Os toques aqui dependem do iPhone aceitar.
function drawLock(w, kind, state, family, now, note) {
  const marks = state.marks[kind] ?? {};
  const pending = (kind === 'agua' ? state.cups : state.tasks).filter(i => !marks[i.id]);
  const next = upcoming(state.agenda, now).find(i => daysUntil(i.date, now) > 0 || i.time >= clock(now));
  const done = state.tasks.filter(t => state.marks.rotina[t.id]).length;
  const inline = family === 'accessoryInline';

  if (inline || family === 'accessoryCircular') {
    const lines = kind === 'rotina' ? ['Rotina', inline ? `${done} de ${state.tasks.length}` : `${done}/${state.tasks.length}`]
      : kind === 'agua' ? ['Água', inline ? progress(state) : `${liters(total(state))} L`]
        : next ? [inline ? `${dayLabel(next.date, now)} ${next.time}` : dayLabel(next.date, now), inline ? next.text : next.time]
          : ['Agenda', inline ? 'livre' : '—'];
    if (inline) return label(w, lines.join(' '), 13);
    for (const [i, line] of lines.entries()) label(w, line, i === 0 ? 10 : 14, null, i === 0 ? 'mediumSystemFont' : 'boldSystemFont').centerAlignText?.();
    return undefined;
  }

  if (kind === 'agenda') {
    label(w, next ? `${dayLabel(next.date, now)} ${next.time}` : 'Agenda', 14, null, 'boldSystemFont');
    return label(w, next ? next.text.replace(/\s+/g, ' ') : 'Nenhum compromisso', 13);
  }
  const title = kind === 'rotina' ? `Rotina ${done} de ${state.tasks.length}` : `Água ${progress(state)}`;
  label(w, title, 14, null, 'boldSystemFont');
  if (note) return label(w, note, 12);
  if (pending.length === 0) return label(w, kind === 'rotina' ? 'Tudo feito hoje' : 'Todos os copos marcados', 13);
  for (const item of pending.slice(0, kind === 'rotina' ? 2 : 1)) {
    const row = w.addStack();
    const text = kind === 'rotina' ? `${item.time ? item.time + ' ' : ''}${item.text}` : cupLabel(item.ml);
    label(row, `○ ${text}`, 13);
    row.addSpacer();
    tappable(row, `Marcar ${text}`, `${kind}|1|${item.id}`);
  }
  return undefined;
}

function message(w, text) {
  const t = label(w, text, 12);
  t.lineLimit = 6;
}

function kindFrom(param) {
  const p = String(param ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return p === '' ? 'rotina' : ['rotina', 'agua', 'agenda'].includes(p) ? p : null;
}

async function buildWidget(family, param, action) {
  const w = new ListWidget();
  const lock = family.startsWith('accessory');
  if (!lock) {
    w.backgroundColor = C.bg;
    w.setPadding(14, 14, 14, 14);
  }
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  w.refreshAfterDate = new Date(Math.min(now.getTime() + REFRESH_MS, midnight.getTime()));

  const kind = kindFrom(param);
  if (!kind) {
    message(w, 'Em Parameter, escreva rotina, agua ou agenda.');
    return w;
  }
  const { state, note, problem } = await load(action);
  if (problem) message(w, problem);
  else if (lock) drawLock(w, kind, state, family, now, note);
  else {
    ({ rotina: drawRotina, agua: drawAgua, agenda: drawAgenda })[kind](w, state, family, now, note);
    w.addSpacer();
  }
  return w;
}

// ---------- conectar (script aberto no app Scriptable) ----------
async function say(title, text) {
  const alert = new Alert();
  alert.title = title;
  alert.message = text;
  alert.addAction('OK');
  await alert.presentAlert();
}

async function setup() {
  const old = readKey();
  const alert = new Alert();
  alert.title = 'Organizer';
  alert.message = old ? 'Este iPhone já está conectado. Para trocar, cole a chave nova.'
    : 'Cole a chave copiada no Organizer, em Rotina › Widgets no iPhone.';
  const copied = String(Pasteboard.paste() ?? '').trim();
  alert.addSecureTextField('Chave', KEY_RE.test(copied) ? copied : '');
  alert.addAction('Conectar');
  alert.addCancelAction('Cancelar');
  if ((await alert.presentAlert()) === -1) return;
  const key = alert.textFieldValue(0).trim();
  if (!KEY_RE.test(key)) return say('Chave incompleta', 'Copie de novo no Organizer e rode o script outra vez.');
  try {
    const { status } = await post('/state', { day: dayKey(new Date()) }, key);
    if (status === 404) return say('Chave não encontrada', 'Abra o Organizer com internet, copie a chave de novo e rode o script outra vez.');
    if (status !== 200) return say('Não conectou', `O servidor respondeu ${status}. Tente mais tarde.`);
  } catch (e) {
    return say('Sem conexão', 'Confira a internet e rode o script outra vez.');
  }
  Keychain.set(KEY_NAME, key);
  clearCache();
  return say('Conectado', 'Agora adicione os widgets do Scriptable na Tela de Início e na Tela Bloqueada.');
}

if (config.runsInWidget) Script.setWidget(await buildWidget(config.widgetFamily ?? 'medium', args.widgetParameter, args.widgetAction));
else await setup();
Script.complete();
