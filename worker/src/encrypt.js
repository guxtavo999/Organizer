// Criptografia do texto do push (aes128gcm, RFC 8291 + RFC 8188): só o aparelho consegue ler.
const enc = new TextEncoder();
const EC = { name: 'ECDH', namedCurve: 'P-256' };

const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

function toB64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// Par de chaves descartável de cada envio. `fixed` só existe para conferir com o exemplo do RFC.
async function serverKeys(fixed) {
  if (!fixed) {
    const pair = await crypto.subtle.generateKey(EC, true, ['deriveBits']);
    return { privateKey: pair.privateKey, publicBytes: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) };
  }
  const publicBytes = fromB64url(fixed.publicKey);
  const jwk = { kty: 'EC', crv: 'P-256', d: fixed.privateKey, x: toB64url(publicBytes.slice(1, 33)), y: toB64url(publicBytes.slice(33)) };
  return { privateKey: await crypto.subtle.importKey('jwk', jwk, EC, false, ['deriveBits']), publicBytes };
}

export async function encryptPayload(text, { p256dh, auth }, fixed = null) {
  const clientBytes = fromB64url(p256dh);
  const salt = fixed ? fromB64url(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));
  const { privateKey, publicBytes } = await serverKeys(fixed);
  const clientKey = await crypto.subtle.importKey('raw', clientBytes, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: clientKey }, privateKey, 256));

  const ikm = await hkdf(fromB64url(auth), shared, concat(enc.encode('WebPush: info\0'), clientBytes, publicBytes), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = concat(enc.encode(text), Uint8Array.of(2)); // 2 = último (e único) bloco
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));
  return concat(salt, Uint8Array.of(0, 0, 16, 0, publicBytes.length), publicBytes, cipher); // blocos de 4096
}
