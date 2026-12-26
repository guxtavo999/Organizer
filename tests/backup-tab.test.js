import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { deliver, describe, lastBackupText } from '../js/tabs/backup.js';

const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const setNavigator = value => Object.defineProperty(globalThis, 'navigator', { value, configurable: true });
afterEach(() => { Object.defineProperty(globalThis, 'navigator', original); delete globalThis.document; });

const file = new File(['{}'], 'organizer-backup-2026-12-26.json', { type: 'application/json' });
const sharing = share => setNavigator({ canShare: () => true, share });

test('onde dá para compartilhar arquivo, o backup vai pelo menu Compartilhar', async () => {
  let sent;
  sharing(async data => { sent = data; });
  assert.equal(await deliver(file), 'ok');
  assert.deepEqual(sent, { files: [file] });
});

test('fechar o menu Compartilhar não conta como backup feito', async () => {
  sharing(async () => { throw new DOMException('x', 'AbortError'); });
  assert.equal(await deliver(file), 'cancelado');
});

test('falha ao compartilhar é informada', async () => {
  sharing(async () => { throw new DOMException('x', 'NotAllowedError'); });
  assert.equal(await deliver(file), 'erro');
});

test('textos em português, no singular e no plural', () => {
  assert.equal(describe({ tasks: 1, appointments: 0, exercises: 12, photos: 1 }), '1 tarefa da rotina, 0 compromissos, 12 exercícios, 1 foto');
  assert.equal(lastBackupText('2026-12-26'), 'Último backup: 26/12/2026');
  assert.equal(lastBackupText(null), 'Nenhum backup feito ainda');
});
