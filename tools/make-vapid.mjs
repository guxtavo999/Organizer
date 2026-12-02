// Gera o par de chaves VAPID (P-256) em _scratch/vapid.json. A chave privada NUNCA vai para o git.
// Uso: node tools/make-vapid.mjs
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const out = '_scratch/vapid.json';
if (existsSync(out)) {
  console.error(`${out} já existe; apague para gerar outro par (isso invalida os alarmes já ativados).`);
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = privateKey.export({ format: 'jwk' });
const pub = publicKey.export({ format: 'jwk' });
const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
mkdirSync('_scratch', { recursive: true });
writeFileSync(out, JSON.stringify({ publicKey: raw.toString('base64url'), privateJwk: jwk }, null, 2));
console.log('chave pública:', raw.toString('base64url'));
