# Aba Gym Calc Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 5ª aba "Gym Calc": troca de alimentos por grupo (carboidrato ↔ carboidrato, proteína ↔ proteína), com soma de vários itens e resultado em gramas e, quando houver, em unidades (ovo, scoop de whey).

**Architecture:** Tabela fixa e regras puras em `js/gymcalc.js` (testadas com `node --test`); tela em `js/tabs/gymcalc.js` no molde de `js/tabs/agua.js`, registrada em `TABS` e no cache do `sw.js`. Nada é salvo no aparelho.

**Tech Stack:** HTML/CSS/JS puro (ES modules), `node --test`, sem dependências.

**Spec:** `docs/superpowers/specs/2026-12-11-aba-gym-calc-design.md`

## Global Constraints

- Sem framework nem dependência nova. Textos da interface em pt-BR.
- Valores nutricionais por 100 g, de alimentos **cozidos/prontos**: fonte **TACO 4ª edição** (NEPA/Unicamp); se faltar, **TBCA** (USP). Todo item tem `source`. Nunca escrever valores de memória: conferir na fonte.
- Whey Growth Concentrado 80%: scoop **30 g**, ~**24 g** proteína, ~3 g carboidrato, ~124 kcal por 30 g (rótulo; varia por sabor).
- Entrada em gramas: inteiro de **1 a 2000**. Resultado: gramas inteiros; unidades com 1 casa decimal (vírgula).
- Grupos misturados → aviso "Misture só alimentos do mesmo grupo" e sem resultado. Nenhuma linha válida → "Informe os gramas".
- Repo público: nada de nome do usuário, da nutricionista ou caminhos `C:\Users` em código/commits.
- Branch `feat/gym-calc`. Commits só depois que o usuário autorizar no início da execução; nunca `--no-verify`.

## Review Focus

- Usuário digita "120,5" ou "120 g": linha ignorada (gramas inteiros), sem quebrar a tela → teste em `parseGrams` (Task 1).
- Usuário troca o 1º alimento de "Tenho" para outro grupo: "Quero" passa para o 1º alimento do novo grupo, nunca fica com alvo de grupo errado → teste em `pickTarget` (Task 1).
- Usuário apaga todas as linhas com ✕: fica sempre uma linha vazia → regra na tela (Task 2), conferida no navegador.
- Alvo igual à origem (120 g arroz → arroz): devolve 120 g → teste em `calculate` (Task 1).
- Teclado do iPhone: campo de gramas com `inputmode="numeric"`, sem zoom ao focar (fonte ≥ 16px) → conferido no navegador (Task 2).

---

### Task 1: Tabela e regras (`js/gymcalc.js`)

**Files:**
- Create: `js/gymcalc.js`
- Test: `tests/gymcalc.test.js`

**Interfaces:**
- Produces:
  - `FOODS`: array congelado de `{ id: string, name: string, group: 'carb'|'prot', carb: number, prot: number, kcal: number, source: string, unit?: { one: string, many: string, grams: number } }` (valores por 100 g). Lista do spec ("Lista inicial" + whey). `unit` só em ovo cozido (`{ one: 'ovo', many: 'ovos', grams: <unidade média da fonte> }`) e whey (`{ one: 'scoop', many: 'scoops', grams: 30 }`). No `name` dos itens com unidade vai a dica, ex.: `"Whey Growth 80% (scoop 30 g)"`, `"Ovo cozido (unid. ≈ 50 g)"` (com o valor real da fonte).
  - `GROUP_NUTRIENT = { carb: 'carb', prot: 'prot' }`
  - `findFood(id: string): Food | undefined`
  - `foodsInGroup(group: 'carb'|'prot'): Food[]` (ordem de `FOODS`)
  - `parseGrams(text: string): number | null` — inteiro 1..2000, aceita espaços nas pontas; resto → `null`.
  - `pickTarget(rows, targetId: string): string` — se o alvo é do grupo do 1º alimento das linhas, mantém; senão devolve o id do 1º alimento desse grupo.
  - `calculate(rows: {foodId: string, grams: string}[], targetId: string, foods = FOODS)` →
    `{ status: 'empty' }` | `{ status: 'mixed' }` | `{ status: 'ok', grams: number, amount: number, kcal: number, units: number | null }`
    — linhas com `parseGrams` nulo ou `foodId` desconhecido são ignoradas; nenhuma válida → `empty`; grupos diferentes entre linhas válidas ou alvo → `mixed`. `amount` = total do nutriente do grupo (g, 1 casa); `kcal` = kcal do resultado (inteiro); `units` = `grams / unit.grams` com 1 casa, ou `null`.
  - `formatResult(result, food): string` — `"≈ 178 g de Arroz branco cozido"`; com unidade: `"≈ 5,8 ovos (289 g)"`, `"≈ 1 scoop (30 g)"` (singular quando `units === 1`; `",0"` some).
  - `formatDetail(result, group): string` — `"50 g de carboidrato · 245 kcal"` / `"38,4 g de proteína · 190 kcal"`.

- [ ] **Step 1: Escrever os testes que falham** (`tests/gymcalc.test.js`, estilo de `tests/water.test.js`):
  - `tabela: todo item tem id único, grupo válido, números ≥ 0, nutriente do grupo > 0 e source não vazio`
  - `tabela: whey Growth tem unit scoop de 30 g e ~24 g de proteína por 30 g` → `Math.abs(w.prot * 0.3 - 24) <= 1`
  - `tabela: ovo cozido tem unit com grams entre 40 e 60`
  - `calculate com alimentos fictícios é exato`: foods `a {carb:20}`, `b {carb:10}`, linhas `100 g a + 100 g b`, alvo `a` → `grams === 150`, `amount === 30`.
  - `soma do cardápio: 120 g arroz + 120 g feijão → arroz fica entre 170 e 190 g` (usa `FOODS` reais).
  - `alvo igual à origem devolve os mesmos gramas`: 120 g arroz → arroz → `120`.
  - `troca de proteína com unidade`: 120 g peito de frango → ovo → `units === Math.round(grams / ovo.unit.grams * 10) / 10` e `units !== null`.
  - `grupos misturados`: arroz + frango → `{ status: 'mixed' }`; arroz → frango → `mixed`.
  - `linhas inválidas são ignoradas`: `''`, `'0'`, `'2001'`, `'120,5'`, `'120 g'`, `'abc'` → `parseGrams` `null`; `' 120 '` → `120`; só inválidas → `{ status: 'empty' }`; id desconhecido ignorado.
  - `pickTarget mantém alvo do mesmo grupo e troca alvo de outro grupo para o 1º do grupo`.
  - `formatResult`: `"≈ 5,8 ovos (289 g)"`, `"≈ 1 scoop (30 g)"`, `"≈ 2 scoops (60 g)"`, sem unidade `"≈ 178 g de <name>"`.
  - `formatDetail` com carboidrato e com proteína (vírgula decimal, kcal inteiro).

- [ ] **Step 2: Rodar e ver falhar** — `node --test tests/gymcalc.test.js` → FAIL (módulo não existe).

- [ ] **Step 3: Pesquisar os valores** de cada alimento da lista na TACO 4ª ed. (TBCA quando faltar; medida caseira do ovo médio na TBCA) e anotar em `source` (ex.: `'TACO 4ª ed.'`, `'TBCA'`, `'Rótulo Growth (30 g)'`). Alimento sem fonte confiável sai da lista e é avisado ao usuário.

- [ ] **Step 4: Implementar `js/gymcalc.js`** com as assinaturas acima. Conta: `gramas = Σ(g_i × n_i / 100) ÷ n_alvo × 100`, arredondada para inteiro; `units` sobre os gramas já arredondados.

- [ ] **Step 5: Rodar e ver passar** — `node --test tests/` → tudo PASS (o `assets.test.js` vai falhar por `js/gymcalc.js` fora do cache: incluir `'./js/gymcalc.js'` em `ASSETS` do `sw.js` já nesta task).

- [ ] **Step 6: Commit** `feat: tabela e regras da Gym Calc` (`js/gymcalc.js`, `tests/gymcalc.test.js`, `sw.js`).

### Task 2: Tela da aba (`js/tabs/gymcalc.js`)

**Files:**
- Create: `js/tabs/gymcalc.js`
- Modify: `js/app.js` (import + `TABS = [rotina, agua, agenda, academia, gymcalc]`), `sw.js` (`'./js/tabs/gymcalc.js'` em `ASSETS`, `CACHE_VERSION` `'v9'` → `'v10'`), `styles.css` (estilos da aba)
- Test: `tests/gymcalc-tab.test.js`

**Interfaces:**
- Consumes: tudo que a Task 1 produz.
- Produces: `export default { id: 'gymcalc', label: 'Gym Calc', icon: <svg balança, traço 1.8 como os outros>, mount(el) → cleanup }`.

- [ ] **Step 1: Teste que falha** (padrão de `tests/academia-tab.test.js` / `agenda-tab.test.js`): `cleanup da Gym Calc remove os ouvintes que ela pôs no #view`; e `aba registrada`: `app.js` importa `./tabs/gymcalc.js` e `gymcalc` é o último em `TABS` (leitura do arquivo como texto).
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar a tela** conforme o esboço do spec: cabeçalho `<h1>Gym Calc</h1>`; "Tenho:" linhas `[select alimento] [input gramas] g [✕]`; botão "+ Adicionar alimento"; "Quero:" select com `foodsInGroup` do grupo da 1ª linha; resultado (`formatResult` + `formatDetail`) ou a mensagem de `empty`/`mixed`. Estado em memória: `rows` (começa com 1 linha: 1º alimento, gramas vazio) e `targetId`. Recalcula em `input`/`change` (delegação no `el`), usando `pickTarget` quando muda a 1ª linha. ✕ na última linha a deixa vazia em vez de removê-la. Input com `inputmode="numeric"`. Resultado com `aria-live="polite"`. CSS com os tokens existentes (`.page-head`, `.btn`), fonte dos campos ≥ 16px.
- [ ] **Step 4: Rodar** `node --test tests/` → tudo PASS.
- [ ] **Step 5: Conferir no navegador** com `node tools/serve.mjs` (largura de iPhone): 120 arroz + 120 feijão → arroz ≈ 170–190 g; 120 frango → ovo mostra unidades; 60 g whey → frango; misturar grupos mostra o aviso; "120,5" não quebra; ✕ na única linha deixa uma vazia; 5 abas cabem na barra.
- [ ] **Step 6: Commit** `feat: aba Gym Calc`.
