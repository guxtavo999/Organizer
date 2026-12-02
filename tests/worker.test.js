import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { isAllowedEndpoint, validateSchedule, makeVapidHeader } from '../worker/src/push.js';

const APPLE = 'https://web.push.apple.com/Qabc123';

test('isAllowedEndpoint: só provedores de push conhecidos, em https', () => {
  for (const ok of [APPLE, 'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/x', 'https://wns2.notify.windows.com/x']) {
    assert.equal(isAllowedEndpoint(ok), true, ok);
  }
  for (const bad of ['http://web.push.apple.com/x', 'https://evil.com/', 'https://web.push.apple.com.evil.com/x',
    'https://evil.com/web.push.apple.com', 'https://user@web.push.apple.com/x', 'https://web.push.apple.com:8443/x', 'lixo', '', null, 5]) {
    assert.equal(isAllowedEndpoint(bad), false, String(bad));
  }
});

test('validateSchedule: segundos de 1 a 3600 inteiros e endpoint permitido', () => {
  const sub = { endpoint: APPLE };
  assert.deepEqual(validateSchedule({ subscription: sub, seconds: 60 }), { endpoint: APPLE, seconds: 60 });
  assert.deepEqual(validateSchedule({ subscription: sub, seconds: 3600 }), { endpoint: APPLE, seconds: 3600 });
  for (const seconds of [0, -1, 3601, 1.5, '60', null]) assert.equal(validateSchedule({ subscription: sub, seconds }), null);
  assert.equal(validateSchedule({ subscription: { endpoint: 'https://evil.com/' }, seconds: 60 }), null);
  assert.equal(validateSchedule(null), null);
  assert.equal(validateSchedule({ seconds: 60 }), null);
});

test('makeVapidHeader: JWT ES256 verificável, com aud do provedor e validade de 12 h', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pub = publicKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]).toString('base64url');
  const now = 1_700_000_000_000;
  const header = await makeVapidHeader(APPLE, raw, privateKey.export({ format: 'jwk' }), now);

  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  assert.ok(m, header);
  assert.equal(m[4], raw);
  const claims = JSON.parse(Buffer.from(m[2], 'base64url'));
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.exp, 1_700_000_000 + 12 * 3600);
  assert.match(claims.sub, /^https:\/\//);

  const key = await crypto.subtle.importKey('jwk', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(m[3], 'base64url'), new TextEncoder().encode(`${m[1]}.${m[2]}`),
  );
  assert.equal(valid, true);
});
