# Widgets e avisos da Agenda — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Execução escolhida: nativa, nesta sessão (o usuário pediu para fazer tudo sem novas aprovações).

**Goal:** marcar Rotina e Água por widgets do Scriptable, ver a Agenda neles e receber avisos 7 dias, 3 dias e no dia.

**Architecture:** o app continua gravando primeiro no `localStorage`; quando conectado, `js/cloud.js` manda listas e marcações pendentes ao Worker e aplica as que vêm do widget. O Worker ganha o Durable Object `Organizer` (um por chave), que junta marcações e dispara os avisos com push criptografado. O widget é um arquivo único do Scriptable que fala com `/state` e `/mark`.

**Tech Stack:** JS puro, Cloudflare Workers + Durable Objects, WebCrypto, Scriptable 1.8+. Sem dependências novas.

**Spec:** `docs/superpowers/specs/2026-12-26-widgets-e-avisos-design.md`

## Global Constraints

- Nenhuma chave no repositório, em endereço ou em log. Chave = 32 bytes em base64url (43 caracteres), em `Authorization: Bearer`.
- Sem conexão ativada, o app se comporta como hoje e nada sai do aparelho.
- `RestTimer`, `/schedule` e `/cancel` não mudam; push vazio continua "Descanso acabou".
- Corpo até 64 KB; marcações por 30 dias; limpeza após 90 dias sem uso e sem compromisso pendente.
- Avisos: 7 e 3 dias antes às 09:00, no dia às 08:00, ou 1 hora antes se o compromisso for antes das 09:00. TTL 43200.
- Textos em português; `CACHE_VERSION` sobe para `v12`; tudo do app em `ASSETS`.

## Review Focus

- Marcar no app sem internet enquanto o widget marca outra coisa: as duas marcações ficam (Tarefa 3).
- Desmarcar no app algo marcado antes no widget: não volta marcado (Tarefas 1 e 3).
- Mudar algo no app enquanto um envio está em andamento: a mudança não se perde (Tarefa 3).
- Compromisso às 00:30: o aviso sai às 23:30 da véspera e não diz "Hoje" (Tarefa 1).
- Widget desenhado ontem e tocado hoje: a marcação vale para hoje (Tarefa 5).

### Tarefa 1: regras do servidor

**Files:** Create `worker/src/store.js`, `worker/src/reminders.js`; Test `tests/store.test.js`, `tests/reminders.test.js`

**Interfaces (Produces):**
- `applySync(data|null, body, now): { data, reply } | null` (`null` = corpo inválido)
- `applyMark(data, { day, kind, id, on, at }, now): data | null`
- `stateFor(data, day): { tasks, cups, goal, agenda, marks: { rotina: {id: true}, agua: {id: true} } }`
- `nextAlarm(data): number`, `dueReminders(data, now): Reminder[]`, `expired(data, now): boolean`
- `remindersFor(item, tz): [{ key, kind: 'd7'|'d3'|'d0', at, title, body }]`, `zonedTime(date, time, tz): ms`
- Marcações no servidor: `{ rotina|agua: { [dia]: { [id]: { on, at } } } }`.

- [ ] Testes: vence a mais recente; `on: false` é guardado; `at` no futuro vira `now`; dia com mais de 30 dias sai; fuso `America/Sao_Paulo` e um com horário de verão; virada de ano; 09:00/08:00/1 hora antes; aviso já passado não entra; aviso vencido e ainda não enviado continua na fila após novo sync; editar refaz e excluir cancela; aviso enviado não repete.
- [ ] Rodar (falha), implementar, rodar (passa), commit.

### Tarefa 2: rotas, criptografia do push e alarme

**Files:** Create `worker/src/encrypt.js`; Modify `worker/src/index.js`, `worker/src/push.js`, `worker/wrangler.toml`; Test `tests/encrypt.test.js`, `tests/worker-routes.test.js`

**Interfaces (Produces):**
- `encryptPayload(text, { p256dh, auth }, test?): Promise<Uint8Array>` (aes128gcm)
- `sendPush(endpoint, env, message?)`, com `message = { payload, keys, ttl }`
- `POST /sync` e `/disconnect` exigem a origem do site; `/state` e `/mark` só a chave; 401 sem chave, 404 chave desconhecida, 413 acima de 64 KB.

- [ ] Testes: vetor do RFC 8291 (apêndice A); rotas acima; alarme envia e remove da fila; 410 desliga os avisos; 503 mantém na fila.
- [ ] Rodar, implementar, `npx wrangler deploy --dry-run`, commit.

### Tarefa 3: sincronização no app

**Files:** Create `js/cloud.js`; Modify `js/storage.js`, `js/tabs/rotina.js`, `js/tabs/agua.js`, `js/app.js`; Test `tests/cloud.test.js`

**Interfaces (Produces):**
- `storage.js`: `onLocalChange(fn)`, `loadPending`, `savePending`, `applyRemoteMarks`
- `cloud.js`: `createCloud({ store, fetch, now, getSubscription, onMarks })` → `{ connected(), key(), connect(), sync(), schedule(), disconnect(), alertsOn(), setAlerts(on) }`

- [ ] Testes: os do Review Focus; sem conexão nada é gravado nem enviado; desconectar sem internet mantém a chave.
- [ ] Rodar, implementar, commit.

### Tarefa 4: avisos e tela Widgets

**Files:** Modify `sw.js`, `js/push.js`, `js/tabs/agenda.js`, `js/tabs/rotina.js`, `js/app.js`, `styles.css`; Create `js/tabs/widgets.js`; Test `tests/sw.test.js`

- [ ] Testes: push com texto mostra o texto; vazio mostra o descanso; toque abre a Agenda.
- [ ] Implementar "Ativar avisos" (visível sempre que desligados), a tela Widgets e "Desconectar". Conferir no Chromium. Commit.

### Tarefa 5: widget

**Files:** Create `widget/organizer.js`; Test `tests/widget.test.js` (Scriptable simulado)

- [ ] Testes: três widgets em cada tamanho e na tela de bloqueio; toque manda `/mark` com o dia de hoje; sem internet mostra os últimos dados com "sem conexão"; 404 pede para conectar; nada de chave no arquivo.
- [ ] Implementar, commit.

### Tarefa 6: documentação, PR e publicação

- [ ] README (privacidade, widgets, avisos), `docs/WIDGETS.md`.
- [ ] `npm test`, revisão da branch, PR.
- [ ] Publicar o Worker, conferir `/`, depois juntar o PR (o app só pode ir ao ar depois do servidor).
