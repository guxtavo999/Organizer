import { FOODS, findFood, foodsInGroup, pickTarget, refGroup, calculate, formatResult, formatDetail } from '../gymcalc.js';

const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

const GROUP_LABEL = { carb: 'Carboidratos', prot: 'Proteínas' };

const options = (foods, selected) => foods
  .map(f => `<option value="${f.id}" ${f.id === selected ? 'selected' : ''}>${f.name}</option>`).join('');

const allOptions = selected => Object.keys(GROUP_LABEL)
  .map(g => `<optgroup label="${GROUP_LABEL[g]}">${options(foodsInGroup(g), selected)}</optgroup>`).join('');

export default {
  id: 'gymcalc',
  label: 'Gym Calc',
  icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M8 20h8M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  mount(el) {
    // Nada é salvo: a aba sempre abre limpa, com uma linha vazia.
    let rows = [{ foodId: FOODS[0].id, grams: '' }];
    let targetId = FOODS[0].id;

    function render() {
      const group = refGroup(rows);
      el.innerHTML = `
        <header class="page-head"><h1>Gym Calc</h1></header>
        <p class="routine-hint">Troca carboidrato por carboidrato e proteína por proteína, mantendo a mesma quantidade.</p>
        <section class="calc">
          <h2 class="form-section">Tenho</h2>
          <div class="cup-rows">
            ${rows.map((r, i) => `
              <div class="cup-row calc-row">
                <select name="food" data-i="${i}" aria-label="Alimento ${i + 1}">${allOptions(r.foodId)}</select>
                <span class="ml-input"><input type="text" inputmode="numeric" name="grams" data-i="${i}" aria-label="Gramas do alimento ${i + 1}" placeholder="0"><span>g</span></span>
                <button type="button" class="icon-btn" data-act="remove" data-i="${i}" aria-label="Remover alimento ${i + 1}">${X_ICON}</button>
              </div>`).join('')}
          </div>
          <button type="button" class="btn wide" data-act="add">+ Adicionar alimento</button>
          <h2 class="form-section">Quero</h2>
          <select name="target" class="calc-target" aria-label="Alimento desejado">${options(foodsInGroup(group), targetId)}</select>
          <p class="calc-result" aria-live="polite"><strong></strong><span></span></p>
        </section>`;
      el.querySelectorAll('input[name="grams"]').forEach(input => { input.value = rows[Number(input.dataset.i)].grams; });
      updateResult();
    }

    // Só "Quero" e o resultado mudam enquanto digita: redesenhar tudo tiraria o foco do campo.
    function updateResult() {
      const newTarget = pickTarget(rows, targetId);
      if (newTarget !== targetId) {
        targetId = newTarget;
        el.querySelector('select[name="target"]').innerHTML = options(foodsInGroup(refGroup(rows)), targetId);
      }
      const box = el.querySelector('.calc-result');
      const strong = box.querySelector('strong');
      const span = box.querySelector('span');
      const r = calculate(rows, targetId);
      box.classList.toggle('warn', r.status === 'mixed');
      box.classList.toggle('ok', r.status === 'ok');
      if (r.status === 'ok') {
        const target = findFood(targetId);
        strong.textContent = formatResult(r, target);
        span.textContent = formatDetail(r, target.group);
      } else {
        strong.textContent = r.status === 'mixed' ? 'Misture só alimentos do mesmo grupo' : 'Informe os gramas';
        span.textContent = '';
      }
    }

    function onClick(e) {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.act === 'add') {
        rows.push({ foodId: foodsInGroup(refGroup(rows))[0].id, grams: '' });
        render();
        el.querySelectorAll('input[name="grams"]')[rows.length - 1]?.focus();
      }
      if (btn.dataset.act === 'remove') {
        const i = Number(btn.dataset.i);
        if (rows.length === 1) rows[0].grams = '';
        else rows.splice(i, 1);
        targetId = pickTarget(rows, targetId);
        render();
      }
    }

    function onInput(e) {
      if (e.target.name !== 'grams') return;
      rows[Number(e.target.dataset.i)].grams = e.target.value;
      updateResult();
    }

    function onChange(e) {
      if (e.target.name === 'food') {
        rows[Number(e.target.dataset.i)].foodId = e.target.value;
        targetId = pickTarget(rows, targetId);
        render();
      } else if (e.target.name === 'target') {
        targetId = e.target.value;
        updateResult();
      }
    }

    // #view é compartilhado entre abas: estes ouvintes precisam sair no cleanup.
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);

    render();

    return () => {
      el.removeEventListener('click', onClick);
      el.removeEventListener('input', onInput);
      el.removeEventListener('change', onChange);
    };
  },
};
