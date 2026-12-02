// Gera o logo do Organizer: anel de 4 arcos (um por aba, na ordem da barra) com um ponto no centro.
// Saídas: icons/icon-{180,192,512}.png e icons/logo.svg. Rodar: node tools/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BG_TOP = [0x16, 0x26, 0x46];
const BG_BOTTOM = [0x0b, 0x14, 0x26];
const DOT_COLOR = [0xff, 0xf7, 0xe6];
const CENTER = 0.5, RING = 0.3, HALF = 0.065, DOT = 0.07; // normalizado (0..1)
const VISIBLE_GAP = 12 * Math.PI / 180; // abertura visível entre os arcos
const CAP = HALF / RING; // as pontas arredondadas avançam esse ângulo
const GAP_C = VISIBLE_GAP + 2 * CAP;
const SWEEP = Math.PI / 2 - GAP_C;
// Sentido horário a partir do topo-direita: Rotina, Água, Agenda, Academia.
const ARCS = [
  { color: [0xff, 0xb5, 0x47], hex: '#ffb547' }, // Rotina: âmbar (manhã)
  { color: [0x4a, 0x9d, 0xff], hex: '#4a9dff' }, // Água: azul
  { color: [0x4c, 0xd0, 0x8a], hex: '#4cd08a' }, // Agenda: verde
  { color: [0xff, 0x7a, 0x66], hex: '#ff7a66' }, // Academia: coral (energia)
].map((a, i) => {
  const start = -Math.PI / 2 + i * Math.PI / 2 + GAP_C / 2;
  return { ...a, start, end: start + SWEEP };
});

const pt = a => [CENTER + RING * Math.cos(a), CENTER + RING * Math.sin(a)];
const TAU = Math.PI * 2;

// Retorna a cor do arco que cobre (x, y), ou null.
function arcAt(x, y) {
  const dx = x - CENTER, dy = y - CENTER;
  const d = Math.hypot(dx, dy);
  const theta = Math.atan2(dy, dx);
  for (const arc of ARCS) {
    const t = (((theta - arc.start) % TAU) + TAU) % TAU;
    if (t <= SWEEP) {
      if (Math.abs(d - RING) <= HALF) return arc;
      continue;
    }
    const [x0, y0] = pt(arc.start), [x1, y1] = pt(arc.end);
    if (Math.min(Math.hypot(x - x0, y - y0), Math.hypot(x - x1, y - y1)) <= HALF) return arc;
  }
  return null;
}

function colorAt(x, y, py) {
  if (Math.hypot(x - CENTER, y - CENTER) <= DOT) return DOT_COLOR;
  const arc = arcAt(x, y);
  if (arc) return arc.color;
  const t = py;
  return BG_TOP.map((c, i) => c + (BG_BOTTOM[i] - c) * t);
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function png(size) {
  const row = size * 3 + 1;
  const raw = Buffer.alloc(size * row);
  const S = 4; // supersampling 4x4 para bordas suaves
  for (let py = 0; py < size; py++) {
    raw[py * row] = 0;
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const x = (px + (sx + 0.5) / S) / size;
        const y = (py + (sy + 0.5) / S) / size;
        const c = colorAt(x, y, y);
        for (let k = 0; k < 3; k++) acc[k] += c[k];
      }
      const o = py * row + 1 + px * 3;
      for (let k = 0; k < 3; k++) raw[o + k] = Math.round(acc[k] / (S * S));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB (sem transparência: o iOS exige fundo opaco)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// SVG com viewBox 0..100 (mesma geometria do PNG).
function svg() {
  const n = v => (v * 100).toFixed(2);
  const paths = ARCS.map(a => {
    const [x0, y0] = pt(a.start), [x1, y1] = pt(a.end);
    return `  <path d="M${n(x0)} ${n(y0)} A${n(RING)} ${n(RING)} 0 0 1 ${n(x1)} ${n(y1)}" fill="none" stroke="${a.hex}" stroke-width="${n(2 * HALF)}" stroke-linecap="round"/>`;
  });
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
    `  <rect width="100" height="100" fill="#${BG_TOP.map(c => c.toString(16).padStart(2, '0')).join('')}"/>`,
    ...paths,
    `  <circle cx="${n(CENTER)}" cy="${n(CENTER)}" r="${n(DOT)}" fill="#fff7e6"/>`,
    '</svg>',
    '',
  ].join('\n');
}

const dir = join(import.meta.dirname, '..', 'icons');
mkdirSync(dir, { recursive: true });
for (const s of [180, 192, 512]) writeFileSync(join(dir, `icon-${s}.png`), png(s));
writeFileSync(join(dir, 'logo.svg'), svg());
console.log('ícones e logo gerados em', dir);
