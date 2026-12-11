export const MIN_GRAMS = 1;
export const MAX_GRAMS = 2000;

const TACO = 'TACO 4ª ed.';

// Valores por 100 g, já cozidos/prontos (como se pesa no prato).
// group diz o que fica igual na troca: 'carb' = carboidrato, 'prot' = proteína.
const f = (id, name, group, kcal, prot, carb, source, unit) =>
  Object.freeze({ id, name, group, kcal, prot, carb, source, ...(unit ? { unit: Object.freeze(unit) } : {}) });

export const FOODS = Object.freeze([
  f('arroz', 'Arroz branco cozido', 'carb', 128, 2.5, 28.1, TACO),
  f('arroz-integral', 'Arroz integral cozido', 'carb', 124, 2.6, 25.8, TACO),
  f('feijao-carioca', 'Feijão carioca cozido', 'carb', 76, 4.8, 13.6, TACO),
  f('feijao-preto', 'Feijão preto cozido', 'carb', 77, 4.5, 14.0, TACO),
  f('macarrao', 'Macarrão cozido', 'carb', 158, 5.8, 30.86, 'IBGE POF 2008-2009'),
  f('batata', 'Batata inglesa cozida', 'carb', 52, 1.2, 11.9, TACO),
  f('batata-doce', 'Batata-doce cozida', 'carb', 77, 0.6, 18.4, TACO),
  f('mandioca', 'Mandioca cozida', 'carb', 125, 0.6, 30.1, TACO),
  // Goma hidratada (a de pacote, úmida). Sem valor em tabela oficial; as marcas ficam em 55–58 g de carboidrato.
  f('tapioca', 'Goma de tapioca hidratada', 'carb', 224, 0, 56, 'Rótulo Yoki tapioca semi-pronta (100 g)'),
  f('pao-frances', 'Pão francês', 'carb', 300, 8.0, 58.6, TACO),
  f('cuscuz', 'Cuscuz de milho cozido', 'carb', 113, 2.2, 25.3, TACO),
  f('maca', 'Maçã', 'carb', 56, 0.3, 15.2, TACO),
  f('pera', 'Pera', 'carb', 53, 0.6, 14.0, TACO),
  f('banana', 'Banana prata', 'carb', 98, 1.3, 26.0, TACO),
  f('uva', 'Uva', 'carb', 53, 0.7, 13.6, TACO),
  f('abacaxi', 'Abacaxi', 'carb', 48, 0.9, 12.3, TACO),
  f('manga', 'Manga', 'carb', 51, 0.9, 12.8, TACO),
  f('mamao', 'Mamão papaia', 'carb', 40, 0.5, 10.4, TACO),
  f('laranja', 'Laranja pera', 'carb', 37, 1.0, 8.9, TACO),
  f('melancia', 'Melancia', 'carb', 33, 0.9, 8.1, TACO),
  f('frango-grelhado', 'Peito de frango grelhado', 'prot', 159, 32.0, 0, TACO),
  f('frango-desfiado', 'Frango cozido desfiado', 'prot', 163, 31.5, 0, TACO),
  f('patinho', 'Patinho grelhado', 'prot', 219, 35.9, 0, TACO),
  f('alcatra', 'Alcatra grelhada', 'prot', 241, 31.9, 0, TACO),
  f('merluza', 'Peixe (merluza) assado', 'prot', 122, 26.6, 0, TACO),
  f('lombo', 'Lombo suíno assado', 'prot', 210, 35.7, 0, TACO),
  f('ovo', 'Ovo cozido (unid. ≈ 50 g)', 'prot', 146, 13.3, 0.6, `${TACO} (nutrientes); unidade de 50 g: peso médio usual, não verificado em tabela`, { one: 'ovo', many: 'ovos', grams: 50 }),
  f('mucarela', 'Muçarela', 'prot', 330, 22.6, 3.0, TACO),
  // Rótulo: 30 g = 24 g proteína, ~3 g carboidrato, ~124 kcal (varia um pouco por sabor).
  f('whey', 'Whey Growth 80% (scoop 30 g)', 'prot', 413, 80, 10, 'Rótulo Growth Concentrado 80%', { one: 'scoop', many: 'scoops', grams: 30 }),
]);

const NUTRIENT_LABEL = { carb: 'carboidrato', prot: 'proteína' };

export function findFood(id) {
  return FOODS.find(food => food.id === id);
}

export function foodsInGroup(group) {
  return FOODS.filter(food => food.group === group);
}

export function parseGrams(text) {
  const t = String(text ?? '').trim();
  if (!/^\d+$/.test(t)) return null;
  const g = Number(t);
  return g >= MIN_GRAMS && g <= MAX_GRAMS ? g : null;
}

// Grupo que manda na troca: o da 1ª linha preenchida. Linha só com alimento escolhido
// (sem gramas) não conta, senão a linha vazia do início prenderia o grupo.
export function refGroup(rows) {
  const filled = rows.find(r => findFood(r.foodId) && parseGrams(r.grams) !== null);
  return findFood((filled ?? rows[0])?.foodId)?.group;
}

export function pickTarget(rows, targetId) {
  const group = refGroup(rows);
  if (!group || findFood(targetId)?.group === group) return targetId;
  return foodsInGroup(group)[0].id;
}

const round1 = n => Math.round(n * 10) / 10;

export function calculate(rows, targetId, foods = FOODS) {
  const valid = rows
    .map(r => ({ food: foods.find(x => x.id === r.foodId), grams: parseGrams(r.grams) }))
    .filter(r => r.food && r.grams !== null);
  if (valid.length === 0) return { status: 'empty' };
  const target = foods.find(x => x.id === targetId);
  const group = valid[0].food.group;
  if (!target || target.group !== group || valid.some(r => r.food.group !== group)) return { status: 'mixed' };
  const total = valid.reduce((sum, r) => sum + r.grams * r.food[group] / 100, 0);
  const grams = Math.round(total / target[group] * 100);
  return {
    status: 'ok',
    grams,
    amount: round1(total),
    kcal: Math.round(grams * target.kcal / 100),
    units: target.unit ? round1(grams / target.unit.grams) : null,
  };
}

const num = n => String(n).replace('.', ',');

export function formatResult(result, food) {
  if (!food.unit || result.units === null) return `≈ ${result.grams} g de ${food.name}`;
  const word = result.units === 1 ? food.unit.one : food.unit.many;
  return `≈ ${num(result.units)} ${word} (${result.grams} g)`;
}

export function formatDetail(result, group) {
  return `${num(result.amount)} g de ${NUTRIENT_LABEL[group]} · ${result.kcal} kcal`;
}
