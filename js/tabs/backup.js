import { todayKey } from '../date.js';
import { backupFileName, buildBackup, parseBackup, restoreBackup, summarize } from '../backup.js';
import { loadLastBackup, saveLastBackup } from '../storage.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const formatKey = key => key.split('-').reverse().join('/');

export function describe({ tasks, appointments, exercises, photos }) {
  return [
    plural(tasks, 'tarefa da rotina', 'tarefas da rotina'),
    plural(appointments, 'compromisso', 'compromissos'),
    plural(exercises, 'exercício', 'exercícios'),
    plural(photos, 'foto', 'fotos'),
  ].join(', ');
}

export function lastBackupText(key) {
  return key ? `Último backup: ${formatKey(key)}` : 'Nenhum backup feito ainda';
}

// iPhone: abre o menu Compartilhar (Salvar em Arquivos, AirDrop...). Onde não há, baixa o arquivo.
// → 'ok' | 'cancelado' | 'erro'
export async function deliver(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'ok';
    } catch (e) {
      return e?.name === 'AbortError' ? 'cancelado' : 'erro';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'ok';
}

// Tela aberta pela Rotina; não aparece na barra de abas.
export default {
  id: 'backup',
  parent: 'rotina',

  mount(el, { open }) {
    let alive = true;
    let file = null;    // arquivo já pronto: no iOS o Compartilhar só abre se for chamado logo após o toque
    let pending = null; // backup escolhido, esperando confirmação

    el.innerHTML = `
      <button type="button" class="back-link" data-act="back">‹ Rotina</button>
      <header class="page-head"><h1>Backup</h1></header>
      <section class="backup-card">
        <h2>Salvar uma cópia</h2>
        <p>Gera um arquivo com sua rotina, água, agenda, treinos e fotos. Guarde fora do app, por exemplo no iCloud Drive.</p>
        <p class="backup-last"></p>
        <p class="save-error" data-box="export" role="alert" hidden></p>
        <button type="button" class="btn primary wide" data-act="export" disabled>Preparando…</button>
      </section>
      <section class="backup-card">
        <h2>Restaurar</h2>
        <div data-box="pick">
          <p>Escolha um arquivo de backup. Você confirma antes de qualquer mudança.</p>
          <label class="btn wide file-btn">Escolher arquivo<input type="file" name="backup" accept=".json,application/json" hidden></label>
        </div>
        <div data-box="confirm" hidden>
          <p class="backup-found"></p>
          <p class="save-error">Restaurar apaga o que está no app agora e coloca o conteúdo deste backup no lugar.</p>
          <div class="form-actions">
            <button type="button" class="btn" data-act="cancel">Cancelar</button>
            <button type="button" class="btn primary" data-act="restore">Restaurar</button>
          </div>
        </div>
        <p class="backup-status" role="status" hidden></p>
        <p class="save-error" data-box="import" role="alert" hidden></p>
      </section>`;
    const $ = sel => el.querySelector(sel);
    const exportBtn = $('[data-act="export"]');

    function message(sel, text) {
      const box = $(sel);
      box.textContent = text;
      box.hidden = !text;
    }

    const showLast = () => { $('.backup-last').textContent = lastBackupText(loadLastBackup()); };

    function showConfirm(backup) {
      pending = backup;
      if (backup) {
        const when = backup.createdAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
        $('.backup-found').textContent = `Backup de ${when}: ${describe(summarize(backup))}.`;
      }
      $('[data-box="confirm"]').hidden = !backup;
      $('[data-box="pick"]').hidden = Boolean(backup);
    }

    async function prepare() {
      file = null;
      exportBtn.disabled = true;
      exportBtn.textContent = 'Preparando…';
      message('[data-box="export"]', '');
      try {
        const { backup, missingPhotos } = await buildBackup();
        if (!alive) return;
        file = new File([JSON.stringify(backup)], backupFileName(), { type: 'application/json' });
        if (backup.photos === null) message('[data-box="export"]', 'Não consegui ler as fotos. O arquivo vai só com os textos e marcações.');
        else if (missingPhotos) message('[data-box="export"]', `${plural(missingPhotos, 'foto não pôde ser lida e ficará', 'fotos não puderam ser lidas e ficarão')} fora do arquivo.`);
        exportBtn.disabled = false;
      } catch {
        if (alive) message('[data-box="export"]', 'Não consegui ler os dados deste aparelho. Feche e abra o app e tente de novo.');
      }
      if (alive) exportBtn.textContent = 'Salvar backup';
    }

    async function onClick(e) {
      const act = e.target.closest('button')?.dataset.act;
      if (act === 'back') return open('rotina');
      if (act === 'cancel') return showConfirm(null);
      if (act === 'export' && file) {
        const result = await deliver(file);
        if (result === 'ok') saveLastBackup(todayKey());
        if (!alive) return;
        showLast();
        if (result === 'erro') message('[data-box="export"]', 'Não consegui abrir o menu de compartilhar. Tente de novo.');
        return;
      }
      if (act === 'restore' && pending) {
        const backup = pending;
        showConfirm(null);
        const ok = await restoreBackup(backup);
        if (!alive) return;
        if (ok) message('.backup-status', 'Backup restaurado. Seus dados já estão nas abas.');
        else message('[data-box="import"]', 'Não consegui restaurar. Pode faltar espaço neste aparelho. Nada foi alterado.');
        prepare();
      }
    }

    async function onChange(e) {
      const chosen = e.target.files?.[0];
      if (e.target.name !== 'backup' || !chosen) return;
      message('.backup-status', '');
      message('[data-box="import"]', '');
      const text = await chosen.text().catch(() => '');
      e.target.value = '';
      if (!alive) return;
      const { backup, error } = parseBackup(text);
      if (error) message('[data-box="import"]', error);
      else showConfirm(backup);
    }

    // #view é compartilhado entre abas: estes ouvintes precisam sair no cleanup.
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    showLast();
    prepare();

    return () => {
      alive = false;
      el.removeEventListener('click', onClick);
      el.removeEventListener('change', onChange);
    };
  },
};
