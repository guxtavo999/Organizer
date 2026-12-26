// Tela "Widgets" (aberta pela aba Rotina): passo a passo do Scriptable, copiar código e chave, desconectar.
import { cloud } from './cloud.js';

const SCRIPTABLE_URL = 'https://apps.apple.com/app/id1405459188';

export function createWidgetsScreen() {
  let el = null;
  let back = null;
  let code = null; // carregado antes do toque: o iOS só deixa copiar dentro do toque

  function status(text, bad = false) {
    const box = el?.querySelector('.widgets-status');
    if (!box) return;
    box.textContent = text;
    box.hidden = !text;
    box.classList.toggle('bad', bad);
  }

  function render() {
    if (!el) return;
    el.innerHTML = `
      <header class="page-head"><h1>Widgets</h1><button type="button" class="btn" data-act="back">Voltar</button></header>
      <p class="routine-hint">Marque a Rotina e a Água e veja a Agenda sem abrir o Organizer. Os widgets ficam no Scriptable, um app gratuito.</p>
      <p class="widgets-status" role="status" hidden></p>
      <ol class="steps">
        <li>Instale o <a href="${SCRIPTABLE_URL}" target="_blank" rel="noopener">Scriptable</a> pela App Store.
          <button type="button" class="btn" data-act="copy-code">Copiar código</button></li>
        <li>No Scriptable, toque em <b>+</b>, cole o código e dê o nome <b>Organizer</b>.
          <button type="button" class="btn" data-act="copy-key">Copiar chave</button></li>
        <li>Toque em ▶ no script e cole a chave quando ele pedir.</li>
        <li>Na Tela de Início, segure o dedo, toque em <b>Editar</b> › <b>Adicionar Widget</b> › <b>Scriptable</b> e escolha o tamanho.</li>
        <li>Segure o widget e toque em <b>Editar Widget</b>. Em <b>Script</b>, escolha Organizer. Em <b>When Interacting</b>, escolha <b>Run Script</b>. Em <b>Parameter</b>, escreva <b>rotina</b>, <b>agua</b> ou <b>agenda</b>.</li>
        <li>Na Tela Bloqueada é igual: segure o dedo, toque em <b>Personalizar</b> e adicione o Scriptable abaixo do relógio.</li>
      </ol>
      <p class="routine-hint widgets-actions">Ao copiar a chave, sua rotina, copos e compromissos passam a ficar também no servidor do Organizer. Quem tiver a chave consegue ver e marcar, então não mande para ninguém.</p>
      ${cloud.connected() ? '<button type="button" class="btn danger" data-act="disconnect">Desconectar e apagar do servidor</button>' : ''}`;
  }

  async function copyCode() {
    if (code === null) {
      status('O código ainda não carregou. Confira a internet e toque de novo.', true);
      return loadCode();
    }
    try {
      await navigator.clipboard.writeText(code);
      status('Código copiado. Agora cole num script novo do Scriptable.');
    } catch {
      status('O iPhone não deixou copiar. Tente de novo.', true);
    }
  }

  async function copyKey() {
    const key = cloud.connect();
    if (!key) return status('Não foi possível salvar a chave neste aparelho.', true);
    try {
      await navigator.clipboard.writeText(key);
    } catch {
      render();
      return status('O iPhone não deixou copiar. Tente de novo.', true);
    }
    render();
    status('Chave copiada. Enviando suas listas...');
    const result = await cloud.sync();
    if (result === 'ok') status('Chave copiada e listas enviadas. Cole a chave no Scriptable.');
    else status('Chave copiada, mas as listas ainda não foram enviadas. Abra o app com internet antes de usar o widget.', true);
  }

  async function disconnect() {
    if (!confirm('Desconectar? Os widgets param, os avisos da Agenda são desligados e tudo é apagado do servidor. Suas listas continuam neste iPhone.')) return;
    status('Desconectando...');
    const result = await cloud.disconnect();
    if (!el) return;
    if (result === 'ok') {
      render();
      status('Desconectado. Nada seu ficou no servidor.');
    } else {
      status('Não deu para apagar do servidor, então nada mudou. Confira a internet e tente de novo.', true);
    }
  }

  async function loadCode() {
    try {
      const res = await fetch('./widget/organizer.js');
      if (res.ok) code = await res.text();
    } catch { /* sem rede e fora do cache */ }
  }

  return {
    open(target, onBack) {
      el = target;
      back = onBack;
      render();
      if (code === null) loadCode();
    },
    close() { el = null; },
    onAction(act) {
      if (act === 'back') { el = null; return back(); }
      if (act === 'copy-code') return copyCode();
      if (act === 'copy-key') return copyKey();
      if (act === 'disconnect') return disconnect();
    },
  };
}
