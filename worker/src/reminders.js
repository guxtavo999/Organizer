// Avisos da Agenda: quando cada um sai e o que diz. Puro, roda no Worker e no Node.
const HOUR = 3600000;
const DAY = 24 * HOUR;
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MAX_TEXT = 100;

// Diferença, em ms, entre o relógio do fuso e o UTC naquele instante.
function offsetAt(ms, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms).map(p => [p.type, Number(p.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(ms / 1000) * 1000;
}

const wallClock = (date, time) => {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min);
};

// 'AAAA-MM-DD' + 'HH:MM' no fuso → instante em ms. A segunda passada acerta perto da troca de horário de verão.
export function zonedTime(date, time, tz) {
  const wall = wallClock(date, time);
  const guess = wall - offsetAt(wall, tz);
  return wall - offsetAt(guess, tz);
}

const minusDays = (date, n) => new Date(wallClock(date, '00:00') - n * DAY).toISOString().slice(0, 10);

function shorten(text) {
  const chars = [...text.trim()];
  return chars.length > MAX_TEXT ? chars.slice(0, MAX_TEXT - 1).join('') + '…' : chars.join('');
}

export function remindersFor(item, tz) {
  const { id, date, time } = item;
  const text = shorten(item.text);
  const [, m, d] = date.split('-');
  const when = `${WEEKDAYS[new Date(wallClock(date, '00:00')).getUTCDay()]} ${d}/${m} às ${time}`;
  const make = (kind, at, title, body) => ({ key: [id, date, time, kind].join('|'), kind, at, title: `${title}: ${text}`, body });

  const early = time < '09:00';
  const dayAt = early ? zonedTime(date, time, tz) - HOUR : zonedTime(date, '08:00', tz);
  const eve = dayAt < zonedTime(date, '00:00', tz); // 1 hora antes de um compromisso de madrugada cai na véspera
  return [
    make('d7', zonedTime(minusDays(date, 7), '09:00', tz), 'Em 7 dias', when),
    make('d3', zonedTime(minusDays(date, 3), '09:00', tz), 'Em 3 dias', when),
    make('d0', dayAt, eve ? 'Em 1 hora' : 'Hoje', time),
  ];
}
