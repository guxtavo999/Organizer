// Regras puras da aba Academia.
// Exercício = { id, name, desc, sets, reps, rest } (rest em segundos; 0 = sem timer). A foto fica à parte (photos.js), pelo id.

// Ordem da semana na tela (Seg→Dom); `index` é o Date.getDay().
export const GYM_DAYS = [
  { index: 1, short: 'Seg', long: 'Segunda' },
  { index: 2, short: 'Ter', long: 'Terça' },
  { index: 3, short: 'Qua', long: 'Quarta' },
  { index: 4, short: 'Qui', long: 'Quinta' },
  { index: 5, short: 'Sex', long: 'Sexta' },
  { index: 6, short: 'Sáb', long: 'Sábado' },
  { index: 0, short: 'Dom', long: 'Domingo' },
];

export const DEFAULT_REST = 60;
const MAX_REST = 3600;

const isInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

export function validateExercise(draft) {
  const name = String(draft.name ?? '').trim();
  if (!name) return 'Escreva o nome do exercício.';
  if (name.length > 60) return 'O nome pode ter no máximo 60 letras.';
  if (String(draft.desc ?? '').length > 1000) return 'A descrição está muito grande.';
  if (!isInt(draft.sets, 1, 99)) return 'Séries: informe de 1 a 99.';
  if (!isInt(draft.reps, 1, 999)) return 'Repetições: informe de 1 a 999.';
  if (!isInt(draft.rest, 0, MAX_REST)) return 'Descanso: informe de 0 a 3600 segundos.';
  return null;
}

export function isValidExercise(x) {
  return Boolean(x) && typeof x === 'object' && !Array.isArray(x)
    && typeof x.id === 'string' && x.id !== ''
    && typeof x.name === 'string' && typeof x.desc === 'string'
    && validateExercise(x) === null;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Segundos que faltam (arredonda para cima, nunca negativo).
export function restRemaining(endAt, now) {
  return Math.max(0, Math.ceil((endAt - now) / 1000));
}

export function newExerciseId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + Math.random().toString(36).slice(2, 6);
}
