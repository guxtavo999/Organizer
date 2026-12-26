# Widgets e avisos da Agenda (2026-12-26)

Design: `docs/superpowers/specs/2026-12-26-widgets-e-avisos-design.md`. Plano: `docs/superpowers/plans/2026-12-26-widgets-e-avisos.md`.

## Peças

- `js/cloud.js`: chave, envio e recebimento. `js/storage.js` registra as marcações pendentes (`app-pessoal:nuvem:*`), só quando há chave.
- `js/widgets-screen.js`: tela Widgets, aberta pela Rotina.
- `widget/organizer.js`: script do Scriptable para os três widgets. O app copia este arquivo; mudou o arquivo, é preciso copiar e colar de novo no Scriptable.
- `worker/src/store.js` e `reminders.js`: regras puras. `encrypt.js`: texto do push (RFC 8291). `index.js`: rotas e o Durable Object `Organizer`.

## Servidor

- `POST /sync` e `/disconnect` (app, exigem a origem do site), `/state` e `/mark` (widget). Todas com `Authorization: Bearer <chave>`.
- Marcação = `{ on, at }`, vence a mais recente. Listas: vale sempre a do app.
- Um alarme por chave, no próximo aviso ou na limpeza.
- Publicar: `cd worker && npm ci && npx wrangler deploy`. **O servidor vai antes do app.** O segredo `VAPID_PRIVATE_JWK` já está no Worker e não muda.

## Verificação

- `npm test`, com o Scriptable e o Cloudflare simulados, e o exemplo oficial do RFC 8291.
- Navegador contra o Worker local (`wrangler dev`): conectar, marcar offline, receber marca do widget, desconectar.
- **Falta testar no iPhone:** toques na Tela de Início e na Tela Bloqueada, medidas dos widgets e um aviso entregue pela Apple.
