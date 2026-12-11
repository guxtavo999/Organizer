# Aba Gym Calc — design (2026-12-11)

## Intenção

Nova aba **Gym Calc**: uma calculadora de troca de alimentos para seguir a dieta da nutricionista sem sair do plano. O usuário pesa a comida e quer saber, por exemplo:

- **Troca:** 120 g de arroz = quantos g de macarrão?
- **Soma:** 120 g de arroz + 120 g de feijão = quantos g de arroz?

## Regra da equivalência (decidida com o usuário)

**Troca por grupo.** Cada alimento pertence a um grupo, e o grupo define o que fica igual na troca:

- **Carboidratos** (arroz, feijão, massas, tubérculos, pães, tapioca, frutas): mantém o **carboidrato** igual.
- **Proteínas** (carnes magras, peixe, ovo, queijo): mantém a **proteína** igual.

Conta: `gramas = soma(g_i × nutriente_i / 100) ÷ nutriente_alvo × 100`, onde *nutriente* é o do grupo.
Exemplo: 120 g arroz + 120 g feijão (cozidos) ≈ 178 g de arroz.

Contexto: o plano da nutricionista não diz qual regra ela usa. A lista de trocas de frutas dela não bate exatamente nem por carboidrato nem por kcal: são porções arredondadas. O app não vai coincidir ao grama com ela, e isso foi aceito.

## Objetivos

- Uma tela só para as duas operações (a troca simples é a soma com um item):

```
 Gym Calc
 ─────────────────────────────
 Tenho:
  [Arroz cozido   ▾] [120] g  ✕
  [Feijão cozido  ▾] [120] g  ✕
  + Adicionar alimento
 Quero:
  [Arroz cozido   ▾]
 ─────────────────────────────
  ≈ 178 g de arroz cozido
  (50 g de carboidrato · 245 kcal)
```

- "Quero" só lista alimentos do mesmo grupo dos que estão em "Tenho".
- Resultado atualiza enquanto digita, sem botão "Calcular".
- Abaixo do resultado: total do nutriente do grupo e as kcal (só informação, fora da conta).
- Funciona offline, como o resto do app.

## Não-objetivos

- Trocas entre grupos (ex.: menos arroz para mais carne).
- Cadastro de alimentos pelo usuário (abordagem B, pode vir depois sem refazer nada).
- Busca em API online.
- Histórico, metas diárias ou contagem de macros do dia.
- Outros suplementos ou produtos de marca além do whey listado.
- Folhas e legumes (o plano libera à vontade).

## Anti-objetivos

- Números inventados: todo valor nutricional precisa ter fonte.
- Ficar mais demorado que fazer a conta de cabeça: abrir a aba, escolher, digitar, ler.

## Abordagens consideradas

- **A) Tabela fixa no app (escolhida pelo usuário).** ~30 alimentos embutidos num arquivo JS. Offline, nada para configurar. Contra: alimento novo exige mudança no código.
- B) Tabela fixa + alimentos cadastrados pelo usuário. Mais que o dobro de trabalho e testes; o usuário teria que achar os valores sozinho. Fica para depois, se faltar.
- C) API online. Descartada: quebra o funcionamento offline.

## Como funciona

- **Dados e regras:** `js/gymcalc.js` exporta `FOODS` (cada item: `id`, `name`, `group` = `'carb'` ou `'prot'`, `carb`, `prot`, `kcal` por 100 g, `source`) e funções puras: nutriente do grupo, total de uma lista, gramas equivalentes, validação.
- **Tela:** `js/tabs/gymcalc.js`, id `gymcalc`, rótulo "Gym Calc", registrada no fim de `TABS` (`js/app.js`). Os dois arquivos entram em `ASSETS` do `sw.js`, e `CACHE_VERSION` sobe.
- **Alimentos:** valores de alimentos **cozidos/prontos** (como se pesa no prato), da **TACO 4ª edição** (NEPA/Unicamp). Quando a TACO não tiver o item, usar a **TBCA** (USP) e registrar em `source`. Item sem fonte confiável fica de fora.

### Lista inicial

- Carboidratos: arroz branco, arroz integral, feijão carioca, feijão preto, macarrão, batata inglesa, batata-doce, mandioca, tapioca (goma), pão francês, cuscuz de milho; frutas: maçã, pera, banana prata, uva, abacaxi, manga, mamão, laranja, melancia.
- Proteínas: peito de frango grelhado, frango cozido desfiado, patinho, alcatra, tilápia, lombo suíno, filé mignon suíno, ovo cozido, muçarela, atum em lata (em água), **whey Growth Concentrado 80%**.

### Resultado em unidades (pedido do usuário)

Alguns alimentos têm uma unidade média, e o resultado mostra também quantas unidades dá:

- **Ovo cozido:** unidade média em gramas (sem casca), tirada de tabela de medidas caseiras (ex.: TBCA) e registrada em `source`.
- **Whey Growth Concentrado 80%:** o único whey que o usuário usa. Unidade = **scoop de 30 g**. Valores do rótulo: cerca de **24 g de proteína**, ~3 g de carboidrato e ~124 kcal por 30 g. Os números variam um pouco por sabor; conferir com o pote do usuário.

Exemplo: 120 g de peito de frango → `≈ 5,8 ovos (289 g)`. Unidades com 1 casa decimal; gramas no inteiro.

No item, isso é um campo opcional `unit: { name, grams }` (ex.: `{ name: 'ovo', grams: 50 }`). Alimento sem `unit` mostra só gramas.

## Decisões minhas (para o usuário conferir)

- **Entrada sempre em gramas.** No nome dos alimentos com unidade aparece a dica (ex.: "Whey Growth 80% (scoop 30 g)"), para quem quer digitar 2 scoops = 60 g. A unidade aparece no **resultado**.
- Muçarela fica só em gramas (fatia varia muito).
- **Resultado arredondado para o grama inteiro** (a balança mostra 1 g).
- **Gramas aceitas:** inteiro de 1 a 2000. Linha vazia ou inválida é ignorada na conta; sem nenhuma linha válida, aparece a dica "Informe os gramas".
- **Grupos misturados em "Tenho":** aviso "Misture só alimentos do mesmo grupo" e nenhum resultado.
- **Nada é salvo:** a aba abre limpa, com uma linha vazia. Sem dado guardado, não há o que migrar ou corromper.
- Ícone na barra: uma balança, no mesmo traço dos outros ícones.
- Testes em `node --test` para: tabela (todo item com grupo, números válidos e fonte), conta do exemplo (arroz + feijão → arroz), troca simples, grupos misturados, entradas inválidas, arredondamento, resultado em unidades (ovo e scoop).

## Para o construtor

Estilos exatos, nomes internos e estrutura dos testes ficam a seu critério, seguindo os padrões de `js/tabs/agua.js`, `js/water.js` e `styles.css`. Os valores nutricionais devem ser conferidos na fonte durante a implementação, não escritos de memória.
