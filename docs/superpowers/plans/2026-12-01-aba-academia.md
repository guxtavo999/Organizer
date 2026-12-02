# Aba Academia Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba **Academia**: 7 botões (dias da semana), exercícios por dia (foto, nome, descrição, séries, repetições, descanso), marcar como feito (zera todo dia) e timer de descanso que avisa por notificação push mesmo com o app minimizado.

**Architecture:** App continua estático (GitHub Pages, PWA, `localStorage`). Textos em `localStorage`; fotos reduzidas no aparelho e guardadas em IndexedDB. O alarme com o app em segundo plano usa Web Push: um Cloudflare Worker com Durable Object agenda (`alarm()`) e envia um push **sem payload** (sem criptografia; só assinatura VAPID) quando o descanso acaba; o service worker mostra a notificação.

**Tech Stack:** JS puro (ES modules), IndexedDB, Push API/Notifications (iOS 16.4+, só app na Tela de Início), Cloudflare Workers + Durable Objects (SQLite, plano grátis), WebCrypto (ES256).

**Spec:** conversa de brainstorming de 2026-12-01 (sem doc separado: o usuário dispensou as perguntas e pediu execução autônoma). Decisões: opção 2 (push via servidor); marcação zera todo dia; marcar por exercício.

## Global Constraints

- Chaves do `localStorage` com prefixo `app-pessoal:` (via `storage.js`).
- Toda aba nova: arquivo em `js/tabs/`, registrada em `TABS` (`js/app.js`) e todo arquivo novo em `ASSETS` (`sw.js`); aumentar `CACHE_VERSION` (v7 → v8).
- Caminhos relativos (`./`); imports começam com `.`.
- Textos da interface em pt-BR. Sem dependências no app (zero build).
- Segredos (chave privada VAPID) nunca no git: só como secret do Worker.
- O servidor só aceita pedidos da origem `https://guxtavo999.github.io` e endpoints push de provedores conhecidos; descanso máximo 3600 s.
- Testes: `node --test tests/` deve passar.

## Review Focus

- Foto enorme do iPhone (12 MP): é reduzida para no máx. 800 px de lado maior (JPEG 0,8) antes de guardar.
- IndexedDB indisponível/erro: o exercício salva sem foto e avisa, nada quebra.
- Usuário nega permissão de notificação: timer segue só na tela, com aviso claro.
- Descanso iniciado, app fechado e reaberto: mostra tempo restante ou "acabou" a partir de `endAt` salvo.
- Excluir exercício apaga a foto e a marcação.
- Dia virou com o app aberto: marcações do novo dia vêm zeradas.

---

### Task 1: Regras puras e armazenamento

**Files:**
- Create: `js/gym.js`, `tests/gym.test.js`
- Modify: `js/storage.js`, `tests/storage.test.js`

**Interfaces:**
- Produces (`js/gym.js`): `GYM_DAYS: [{ index: 0|1.., short, long }]` ordem Seg→Dom com `index` = `Date.getDay()`; `validateExercise(draft: {name,desc,sets,reps,rest}): string|null` (nome obrigatório ≤60; sets 1–99, reps 1–999, rest 0–3600, inteiros; desc ≤1000); `isValidExercise(x): boolean` (id string não vazio + mesmas regras); `formatClock(seconds): 'M:SS'`; `restRemaining(endAt: number, now: number): number` (segundos inteiros arredondando para cima, mínimo 0); `newExerciseId(): string`.
- Produces (`js/storage.js`): `loadGym(store?): { [dayIndex:string]: Exercise[] }` com chaves '0'..'6' sempre presentes; `saveGym(gym, store?): boolean`; `loadGymDone(key, store?)` / `saveGymDone(key, marks, store?)` (como `loadRoutineDay`, chave `gym-feito:<AAAA-MM-DD>`); `loadRest(store?): {id, endAt, total}|null` / `saveRest(rest|null, store?)` (chave `gym-descanso`).

- [ ] **Step 1: testes** em `tests/gym.test.js`: `validateExercise` recusa nome vazio/só espaços, sets 0, reps 1000, rest -1, rest 3601, não inteiros; aceita rest 0; `formatClock(90)==='1:30'`, `formatClock(5)==='0:05'`; `restRemaining(10_500, 10_000)===1`, `restRemaining(9_000, 10_000)===0`; `GYM_DAYS` tem 7 itens, primeiro `index 1` ("Seg"), último `index 0` ("Dom"). Em `tests/storage.test.js`: ida e volta de `saveGym/loadGym`; dado corrompido → 7 listas vazias; item inválido descartado; `loadGymDone` de outro dia zerado; `loadRest` com lixo → null; store que lança não quebra.
- [ ] **Step 2:** rodar `node --test tests/` → falha (módulo ausente).
- [ ] **Step 3:** implementar `js/gym.js` e as funções de `storage.js` seguindo o estilo de `agenda.js`/`routine.js` (limpar campos com `clean*`, filtrar com `isValidExercise`).
- [ ] **Step 4:** `node --test tests/` → tudo passa.
- [ ] **Step 5:** commit `feat: regras e armazenamento da aba Academia`.

### Task 2: Fotos (reduzir e guardar em IndexedDB)

**Files:**
- Create: `js/photos.js`, `tests/photos.test.js`

**Interfaces:**
- Produces: `fitSize(w: number, h: number, max = 800): {w, h}` (inteiros, mantém proporção, nunca amplia); `shrinkImage(file: Blob): Promise<Blob>` (createImageBitmap + canvas → JPEG 0,8; respeita rotação EXIF via `imageOrientation: 'from-image'`); `putPhoto(id, blob): Promise<boolean>`; `getPhoto(id): Promise<Blob|null>`; `deletePhoto(id): Promise<void>`. Banco `app-pessoal`, store `fotos`; qualquer erro → `false`/`null`, nunca lança.

- [ ] **Step 1:** testes de `fitSize`: (4032,3024)→(800,600); (3024,4032)→(600,800); (500,300)→(500,300); (1,5000)→ lado menor ≥1.
- [ ] **Step 2:** rodar → falha.
- [ ] **Step 3:** implementar `js/photos.js`. Testar `putPhoto/getPhoto` sem `indexedDB` global → `false`/`null`.
- [ ] **Step 4:** rodar → passa. **Step 5:** commit `feat: fotos da Academia (reduzir e guardar)`.

### Task 3: Servidor do alarme (Cloudflare Worker)

**Files:**
- Create: `worker/wrangler.toml`, `worker/src/index.js`, `worker/src/push.js`, `tools/make-vapid.mjs`, `tests/worker.test.js`
- `worker/package.json` e `.gitignore` já criados.

**Interfaces:**
- Produces (`worker/src/push.js`, sem dependências, roda em Workers e Node): `isAllowedEndpoint(url: string): boolean` (https e host terminando em `.push.apple.com`, ou `fcm.googleapis.com`, `.push.services.mozilla.com`, `.notify.windows.com`); `validateSchedule(body): {endpoint, subscription, seconds}|null` (seconds inteiro 1–3600); `makeVapidHeader(endpoint, publicKey, privateJwk, now = Date.now()): Promise<string>` → `vapid t=<jwt>, k=<publicKey>` (ES256, `aud` = origem do endpoint, `exp` = now+12h, `sub` = `https://guxtavo999.github.io/app-pessoal/`); `sendPush(subscription, env): Promise<Response>` (POST sem corpo, `TTL: 120`, `Urgency: high`, `Content-Length: 0`).
- Produces (`worker/src/index.js`): `POST /schedule` `{subscription, seconds}` → DO `RestTimer` (id por nome = endpoint) guarda a subscription e `setAlarm(now+seconds*1000)`; `POST /cancel` `{endpoint}` → `deleteAlarm`; `OPTIONS` CORS só para `https://guxtavo999.github.io`; `GET /` → "ok". `alarm()` envia o push; resposta 404/410 do provedor → apaga o estado.
- Env: `VAPID_PUBLIC` (var), `VAPID_PRIVATE_JWK` (secret).

- [ ] **Step 1:** `tests/worker.test.js`: `isAllowedEndpoint` aceita `https://web.push.apple.com/x` e recusa `http://...`, `https://evil.com/`, `https://web.push.apple.com.evil.com/`; `validateSchedule` recusa seconds 0, 3601, 1.5, endpoint fora da lista; `makeVapidHeader` gera JWT de 3 partes cuja assinatura verifica com a chave pública (WebCrypto `verify`) e cujas claims têm `aud` correto.
- [ ] **Step 2:** rodar → falha.
- [ ] **Step 3:** implementar `push.js`, `index.js`, `wrangler.toml` (DO com `new_sqlite_classes = ["RestTimer"]`, `compatibility_date` atual), `tools/make-vapid.mjs` (gera par P-256 e grava `_scratch/vapid.json`, imprime só a pública).
- [ ] **Step 4:** rodar → passa. **Step 5:** commit `feat: servidor do alarme de descanso (Cloudflare Worker)`.
- [ ] **Step 6 (deploy):** gerar chaves, `wrangler secret put VAPID_PRIVATE_JWK`, `wrangler deploy`, anotar a URL `*.workers.dev` e a chave pública em `js/config.js` (Task 4). Requer `wrangler login` do usuário.

### Task 4: Cliente do alarme e service worker

**Files:**
- Create: `js/config.js`, `js/push.js`, `tests/push.test.js`
- Modify: `sw.js`

**Interfaces:**
- Produces (`js/config.js`): `PUSH_URL: string`, `VAPID_PUBLIC: string`.
- Produces (`js/push.js`): `urlBase64ToUint8Array(s): Uint8Array`; `pushSupported(): boolean`; `enableAlarm(): Promise<'ok'|'negado'|'sem-suporte'|'erro'>` (pede permissão, registra `pushManager.subscribe({userVisibleOnly:true, applicationServerKey})`, deve ser chamada num toque); `scheduleRest(seconds): Promise<boolean>` (POST `/schedule` com a subscription atual; false se sem subscription/erro); `cancelRest(): Promise<void>`.
- `sw.js`: ouvinte `push` → `showNotification('Descanso acabou', { body: 'Hora da próxima série 💪', tag: 'descanso', renotify: true })`; `notificationclick` → fecha e foca/abre `./`. `CACHE_VERSION = 'v8'`, `ASSETS` + `./js/gym.js`, `./js/photos.js`, `./js/config.js`, `./js/push.js`, `./js/tabs/academia.js`.

- [ ] **Step 1:** teste `urlBase64ToUint8Array` (ida e volta com bytes conhecidos; sem padding). **Step 2:** rodar → falha. **Step 3:** implementar. **Step 4:** rodar → passa. **Step 5:** commit `feat: cliente do alarme e push no service worker`.

### Task 5: A aba Academia

**Files:**
- Create: `js/tabs/academia.js`, `tests/academia-tab.test.js`
- Modify: `js/app.js` (registrar após `agenda`), `styles.css`

**Interfaces:**
- Consumes: Tasks 1, 2, 4.
- Produces: `export default { id: 'academia', label: 'Academia', icon, mount(el) → cleanup }`.

Comportamento:
- **Tela dos dias:** grade com os 7 botões (Seg→Dom), hoje destacado, cada um com "N exercícios".
- **Tela do dia:** voltar, título do dia, "+ Novo"; cada cartão: foto (se houver), nome, "séries × reps · descanso M:SS", descrição, caixa de marcar (feito, zera todo dia) e botão "Descanso". Tocar no nome abre edição.
- **Formulário:** nome, foto (`<input type=file accept=image/*>`, prévia, remover), descrição, séries, repetições, descanso (s, padrão 60), Salvar/Cancelar/Excluir (com confirmação).
- **Timer:** um por vez; faixa fixa no topo (`.rest-bar`) com contagem regressiva e Parar, visível em todas as telas da aba. Estado em `saveRest`. Ao iniciar: `scheduleRest`; se alarme não ativado, botão "Ativar alarme" (toque) antes. Ao acabar com o app aberto: bipe (WebAudio) e "Descanso acabou". Parar → `cancelRest`.
- Cleanup remove todos os ouvintes, intervalos e object URLs.

- [ ] **Step 1:** teste (padrão de `agenda-tab.test.js`): cleanup remove os ouvintes do `#view`. **Step 2:** rodar → falha. **Step 3:** implementar aba + CSS (tokens existentes, estilo dos cartões `.task`). **Step 4:** `node --test tests/` passa; abrir com `node tools/serve.mjs` e conferir no navegador (criar exercício com foto, marcar, timer). **Step 5:** commit `feat: aba Academia`.

### Task 6: Publicar e documentar

- [ ] `docs/HANDOFF.md` atualizado (abas, Worker, como reimplantar, passo do iPhone: reinstalar/abrir pela Tela de Início e ativar o alarme).
- [ ] `git push`; conferir que o Pages publicou; testar `POST /schedule` real com uma subscription de teste não é possível sem iPhone: verificar `GET /` do Worker e CORS via curl.
