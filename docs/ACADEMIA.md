# Aba Academia + servidor do alarme (2026-12-01)

Plano executado: `docs/superpowers/plans/2026-12-01-aba-academia.md`.

## O que é

Aba **Academia**: 7 dias da semana (Seg→Dom); cada dia tem exercícios com nome, foto, descrição ("como fazer"), séries, repetições e descanso (s). Marcar como feito zera todo dia. Botão "Descansar" inicia um timer, que continua contando em todas as abas (`js/rest.js`, faixa `#rest-bar` fora do `#view`); ao acabar, apita na tela e, com o app minimizado, chega uma **notificação push**.

## Onde ficam os dados (no iPhone)

- Textos: `localStorage` (`app-pessoal:academia`, `academia-feito:<data>`, `academia-descanso`).
- Fotos: IndexedDB `app-pessoal` / `fotos` (reduzidas a 800 px, JPEG). `js/photos.js`.

## Alarme com o app minimizado (Web Push)

- Cliente: `js/push.js` (+ `js/config.js` com `PUSH_URL` e a chave pública VAPID). Ouvintes `push` e `notificationclick` em `sw.js`.
- Servidor: `worker/` (Cloudflare Worker + Durable Object `RestTimer`), publicado em `https://app-pessoal-push.app-pessoal-push.workers.dev`. Recebe `POST /schedule {subscription:{endpoint}, seconds}` e `POST /cancel {endpoint}`; no fim do tempo manda um push **sem corpo** assinado com VAPID. Só aceita a origem `https://guxtavo999.github.io` e endpoints de provedores de push conhecidos.
- A chave privada VAPID é secret do Worker (`VAPID_PRIVATE_JWK`) e existe também em `_scratch/vapid.json` (fora do git). Gerar outro par invalida os alarmes já ativados.
- Reimplantar o servidor: `cd worker && npx wrangler deploy` (precisa de `npx wrangler login` na conta Cloudflare). Ver logs: `npx wrangler tail`.

## No iPhone

O alarme só funciona com o app aberto **pela Tela de Início** (iOS 16.4+): abrir a aba Academia → um dia → "Ativar alarme" → permitir notificações. Sem isso o timer funciona só com a tela acesa (o app mantém a tela ligada durante o descanso).

## Verificação feita

- Testes: `node --test tests/` (103).
- Navegador (Chrome headless): criar exercício com foto grande (3000×2000 → 800×533, 7 KB), marcar, timer, persistência após recarregar.
- Push real de ponta a ponta no Chrome: assinatura com nossa chave VAPID → Worker agenda → FCM aceita → service worker mostra "Descanso acabou".
- **Não testado:** entrega pela Apple num iPhone real (mesmo protocolo; teste no aparelho).
