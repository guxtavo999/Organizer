import { test } from 'node:test';
import assert from 'node:assert/strict';
import { urlBase64ToUint8Array, pushSupported, scheduleRest, alarmEnabled } from '../js/push.js';

test('urlBase64ToUint8Array decodifica base64 de URL, com ou sem padding', () => {
  assert.deepEqual([...urlBase64ToUint8Array('AQID')], [1, 2, 3]);
  assert.deepEqual([...urlBase64ToUint8Array('-_8')], [251, 255]);
  assert.deepEqual([...urlBase64ToUint8Array('AQ')], [1]);
});

test('a chave VAPID pública do app tem 65 bytes (ponto P-256 não comprimido)', async () => {
  const { VAPID_PUBLIC } = await import('../js/config.js');
  const bytes = urlBase64ToUint8Array(VAPID_PUBLIC);
  assert.equal(bytes.length, 65);
  assert.equal(bytes[0], 4);
});

test('fora do navegador: sem suporte e sem lançar erro', async () => {
  assert.equal(pushSupported(), false);
  assert.equal(await alarmEnabled(), false);
  assert.equal(await scheduleRest(60), false);
});
