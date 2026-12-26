import { todayKey } from '../date.js';
import { GYM_DAYS, DEFAULT_REST, validateExercise, formatClock, newExerciseId } from '../gym.js';
import { loadGym, saveGym, loadGymDone, saveGymDone } from '../storage.js';
import { shrinkImage, putPhoto, getPhoto, deletePhoto } from '../photos.js';
import { pushSupported, alarmEnabled, enableAlarm } from '../push.js';

const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>';

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const plural = n => `${n} ${n === 1 ? 'exercício' : 'exercícios'}`;
const dayInfo = index => GYM_DAYS.find(d => d.index === index);

export default {
  id: 'academia',
  label: 'Academia',
  icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6M6 6.5v11M18 6.5v11M21 9v6M6 12h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  mount(el, { rest }) {
    let key = todayKey();
    let gym = loadGym();
    let done = loadGymDone(key);
    let view = 'days'; // 'days' | 'day' | 'form'
    let day = new Date().getDay();
    let editingId = null;
    let draftPhoto; // undefined = manter | Blob = nova | null = remover
    let notice = ''; // aviso de falha ao salvar
    let alarm = pushSupported() ? 'desligado' : 'indisponivel'; // 'ligado' | 'desligado' | 'negado' | 'indisponivel'
    const urls = new Map(); // id do exercício → object URL da foto
    let previewUrl = null;

    el.innerHTML = '<div class="gym-screen"></div>';
    const screen = el.querySelector('.gym-screen');

    // ---------- fotos ----------
    function setUrl(id, blob) {
      if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
      if (blob) urls.set(id, URL.createObjectURL(blob)); else urls.delete(id);
    }

    async function loadPhotoInto(box, id) {
      await null; // o cartão ainda não foi pendurado na página quando esta função começa
      if (!urls.has(id)) {
        const blob = await getPhoto(id);
        if (blob && !urls.has(id)) urls.set(id, URL.createObjectURL(blob));
      }
      if (!urls.has(id) || !box.isConnected) return;
      const img = h('img');
      img.alt = '';
      img.src = urls.get(id);
      box.replaceChildren(img);
      box.hidden = false;
    }

    // ---------- alarme ----------
    async function refreshAlarm() {
      if (!pushSupported()) { alarm = 'indisponivel'; return; }
      alarm = (await alarmEnabled()) ? 'ligado' : (typeof Notification !== 'undefined' && Notification.permission === 'denied' ? 'negado' : 'desligado');
      if (view === 'day') renderDay();
    }

    function alarmNotice() {
      if (alarm === 'ligado') return null;
      const box = h('div', 'alarm-note');
      if (alarm === 'desligado') {
        box.append(h('span', '', 'Para o alarme tocar com o app minimizado, ative as notificações.'));
        const btn = h('button', 'btn', 'Ativar alarme');
        btn.type = 'button';
        btn.dataset.act = 'enable-alarm';
        box.append(btn);
      } else if (alarm === 'negado') {
        box.append(h('span', '', 'Notificações bloqueadas. Libere em Ajustes › Notificações › Organizer para o alarme tocar com o app minimizado.'));
      } else {
        return null;
      }
      return box;
    }

    // ---------- telas ----------
    function renderDays() {
      view = 'days';
      screen.replaceChildren();
      const head = h('header', 'page-head');
      head.append(h('h1', '', 'Academia'));
      const grid = h('section', 'gym-days');
      const today = new Date().getDay();
      for (const d of GYM_DAYS) {
        const n = gym[d.index].length;
        const btn = h('button', 'gym-day');
        btn.type = 'button';
        btn.dataset.act = 'day';
        btn.dataset.day = String(d.index);
        btn.classList.toggle('today', d.index === today);
        btn.append(h('span', 'd-name', d.long), h('span', 'd-count', n ? plural(n) : 'Sem treino'));
        grid.append(btn);
      }
      screen.append(head, grid);
    }

    function exerciseCard(ex) {
      const checked = done[ex.id] === true;
      const card = h('article', 'ex');
      card.classList.toggle('done', checked);
      const photo = h('div', 'ex-photo');
      photo.hidden = true;
      const main = h('div', 'ex-main');
      const check = h('button', 'ex-check');
      check.type = 'button';
      check.dataset.act = 'toggle';
      check.dataset.id = ex.id;
      check.setAttribute('aria-pressed', String(checked));
      check.setAttribute('aria-label', `Marcar ${ex.name} como feito`);
      check.innerHTML = `<span class="box">${X_ICON}</span>`;
      const info = h('button', 'ex-info');
      info.type = 'button';
      info.dataset.act = 'edit';
      info.dataset.id = ex.id;
      info.append(h('span', 'ex-name', ex.name), h('span', 'ex-meta', `${ex.sets} × ${ex.reps}${ex.rest ? ` · descanso ${formatClock(ex.rest)}` : ''}`));
      if (ex.desc.trim()) info.append(h('span', 'ex-desc', ex.desc));
      main.append(check, info);
      card.append(photo, main);
      if (ex.rest > 0) {
        const btn = h('button', 'btn ex-rest', `Descansar ${formatClock(ex.rest)}`);
        btn.type = 'button';
        btn.dataset.act = 'rest';
        btn.dataset.id = ex.id;
        card.append(btn);
      }
      loadPhotoInto(photo, ex.id);
      return card;
    }

    function renderDay() {
      view = 'day';
      const list = gym[day];
      screen.replaceChildren();
      const back = h('button', 'back-link', '‹ Dias');
      back.type = 'button';
      back.dataset.act = 'back';
      const head = h('header', 'page-head');
      const add = h('button', 'btn primary', '+ Novo');
      add.type = 'button';
      add.dataset.act = 'new';
      head.append(h('h1', '', dayInfo(day).long), add);
      screen.append(back, head);
      if (notice) {
        const err = h('p', 'save-error', notice);
        err.setAttribute('role', 'alert');
        screen.append(err);
      }
      const note = alarmNotice();
      if (note) screen.append(note);
      if (list.length === 0) {
        const empty = h('div', 'empty-inline small');
        empty.append(h('p', 'empty-title', 'Nenhum exercício'), h('p', 'empty-text', 'Toque em + Novo para montar o treino deste dia.'));
        screen.append(empty);
        return;
      }
      const count = list.filter(e => done[e.id]).length;
      const counter = h('p', 'routine-count', `${count} de ${list.length} feitos hoje`);
      counter.classList.toggle('done', count === list.length);
      const box = h('section', 'exs');
      for (const ex of list) box.append(exerciseCard(ex));
      screen.append(counter, box);
    }

    function renderForm(ex) {
      view = 'form';
      editingId = ex ? ex.id : null;
      draftPhoto = undefined;
      if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
      screen.innerHTML = `
        <header class="page-head"><h1>${ex ? 'Editar exercício' : 'Novo exercício'}</h1></header>
        <form class="appt-form" novalidate>
          <label>Nome do exercício<input type="text" name="name" maxlength="60" autocomplete="off"></label>
          <div class="photo-field">
            <span class="field-label">Foto da execução (opcional)</span>
            <div class="photo-preview" hidden></div>
            <div class="form-actions">
              <label class="btn file-btn">Escolher foto<input type="file" name="photo" accept="image/*" hidden></label>
              <button type="button" class="btn" data-act="photo-remove" hidden>Remover foto</button>
            </div>
          </div>
          <label>Como fazer<textarea name="desc" rows="4" maxlength="1000"></textarea></label>
          <label>Séries<input type="number" name="sets" inputmode="numeric" min="1" max="99"></label>
          <label>Repetições<input type="number" name="reps" inputmode="numeric" min="1" max="999"></label>
          <label>Descanso entre séries (segundos, 0 = sem timer)<input type="number" name="rest" inputmode="numeric" min="0" max="3600"></label>
          <p class="form-error" role="alert" hidden></p>
          <div class="form-actions">
            <button type="button" class="btn" data-act="cancel">Cancelar</button>
            <button type="submit" class="btn primary">Salvar</button>
          </div>
          ${ex ? '<button type="button" class="btn danger" data-act="delete">Excluir</button>' : ''}
        </form>`;
      const f = screen.querySelector('form');
      f.elements.name.value = ex ? ex.name : '';
      f.elements.desc.value = ex ? ex.desc : '';
      f.elements.sets.value = ex ? ex.sets : 3;
      f.elements.reps.value = ex ? ex.reps : 12;
      f.elements.rest.value = ex ? ex.rest : DEFAULT_REST;
      if (ex) {
        getPhoto(ex.id).then(blob => { if (blob && view === 'form' && draftPhoto === undefined) showPreview(blob); });
      }
    }

    function showPreview(blob) {
      const box = screen.querySelector('.photo-preview');
      const remove = screen.querySelector('[data-act="photo-remove"]');
      if (!box) return;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = blob ? URL.createObjectURL(blob) : null;
      if (blob) {
        const img = h('img');
        img.alt = 'Foto do exercício';
        img.src = previewUrl;
        box.replaceChildren(img);
      } else {
        box.replaceChildren();
      }
      box.hidden = !blob;
      remove.hidden = !blob;
    }

    function formError(text) {
      const box = screen.querySelector('.form-error');
      if (!box) return;
      box.textContent = text;
      box.hidden = !text;
    }

    // ---------- ações ----------
    function persistGym() {
      if (!saveGym(gym)) notice = 'Não foi possível salvar neste aparelho. A alteração pode se perder ao fechar o app.';
    }

    function syncDay() {
      const now = todayKey();
      if (now !== key) { key = now; done = loadGymDone(key); }
    }

    async function onClick(e) {
      const btn = e.target.closest('button');
      if (!btn) return;
      const { act, id } = btn.dataset;
      if (act === 'day') { day = Number(btn.dataset.day); notice = ''; syncDay(); renderDay(); return; }
      if (act === 'back') return renderDays();
      if (act === 'new') return renderForm(null);
      if (act === 'cancel') return renderDay();
      if (act === 'edit') {
        const ex = gym[day].find(x => x.id === id);
        if (ex) renderForm(ex);
        return;
      }
      if (act === 'toggle') {
        syncDay();
        if (done[id]) delete done[id]; else done[id] = true;
        if (!saveGymDone(key, done)) notice = 'Não foi possível salvar neste aparelho. A alteração pode se perder ao fechar o app.';
        return renderDay();
      }
      if (act === 'rest') {
        const ex = gym[day].find(x => x.id === id);
        if (ex) rest.start(ex);
        return;
      }
      if (act === 'enable-alarm') {
        const result = await enableAlarm();
        await refreshAlarm();
        if (result === 'negado') alarm = 'negado';
        if (view === 'day') renderDay();
        return;
      }
      if (act === 'photo-remove') {
        draftPhoto = null;
        showPreview(null);
        return;
      }
      if (act === 'delete') {
        if (!confirm('Excluir este exercício?')) return;
        gym[day] = gym[day].filter(x => x.id !== editingId);
        delete done[editingId];
        saveGymDone(key, done);
        deletePhoto(editingId);
        setUrl(editingId, null);
        rest.stopFor(editingId);
        persistGym();
        renderDay();
      }
    }

    async function onChange(e) {
      const input = e.target;
      if (input.name !== 'photo' || !input.files?.[0]) return;
      formError('');
      try {
        draftPhoto = await shrinkImage(input.files[0]);
        showPreview(draftPhoto);
      } catch {
        formError('Não consegui abrir essa foto. Tente outra.');
      }
      input.value = '';
    }

    async function onSubmit(e) {
      e.preventDefault();
      const f = e.target;
      const draft = {
        name: f.elements.name.value.trim(),
        desc: f.elements.desc.value.trim(),
        sets: Number(f.elements.sets.value),
        reps: Number(f.elements.reps.value),
        rest: Number(f.elements.rest.value),
      };
      const error = validateExercise(draft);
      if (error) return formError(error);
      const id = editingId ?? newExerciseId();
      gym[day] = editingId
        ? gym[day].map(x => (x.id === id ? { id, ...draft } : x))
        : [...gym[day], { id, ...draft }];
      notice = '';
      if (draftPhoto instanceof Blob) {
        if (await putPhoto(id, draftPhoto)) setUrl(id, draftPhoto);
        else notice = 'O exercício foi salvo, mas a foto não coube neste aparelho.';
      } else if (draftPhoto === null) {
        await deletePhoto(id);
        setUrl(id, null);
      }
      persistGym();
      renderDay();
    }

    // Ao voltar ao app: o dia pode ter virado.
    function refresh() {
      if (document.visibilityState === 'hidden') return;
      const now = todayKey();
      if (now !== key) {
        key = now;
        done = loadGymDone(key);
        if (view === 'day') renderDay();
      }
    }

    // #view é compartilhado entre abas: estes ouvintes precisam sair no cleanup.
    el.addEventListener('click', onClick);
    el.addEventListener('submit', onSubmit);
    el.addEventListener('change', onChange);
    const onTouch = () => {}; // faz o :active funcionar no iOS
    el.addEventListener('touchstart', onTouch, { passive: true });
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);

    renderDays();
    refreshAlarm();

    return () => {
      el.removeEventListener('click', onClick);
      el.removeEventListener('submit', onSubmit);
      el.removeEventListener('change', onChange);
      el.removeEventListener('touchstart', onTouch, { passive: true });
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
      for (const url of urls.values()) URL.revokeObjectURL(url);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      urls.clear();
    };
  },
};
