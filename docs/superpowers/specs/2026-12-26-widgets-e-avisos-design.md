# Widgets e avisos da Agenda (design)

Data: 2026-12-26 · Situação: aprovado pelo usuário em 2026-12-26, com os nomes das tarefas na tela de bloqueio

## Intenção

Marcar as tarefas da Rotina e os copos de Água sem abrir o Organizer, e não esquecer compromissos. Para isso: três widgets no iPhone (Rotina, Água, Agenda) e notificações antes de cada compromisso.

## Objetivos

- **Rotina:** o widget mostra as tarefas do dia; tocar numa tarefa marca ou desmarca.
- **Água:** widget minimalista, só com os copos para tocar e a quantidade do dia diante da meta.
- **Agenda:** o widget mostra os próximos compromissos.
- **Tela de bloqueio:** versão pequena dos três.
- **Avisos:** notificação 7 dias antes, 3 dias antes e no dia do compromisso.
- O que é marcado no widget aparece no app, e o que é marcado no app aparece no widget.

## Não-objetivos

- Criar ou editar tarefas, copos ou compromissos pelo widget.
- Widgets de Academia e Gym Calc.
- Avisos para as tarefas da Rotina ou para a Água.
- Backup ou uso em mais de um iPhone. O servidor existe só para os widgets e avisos.
- Android.

## Anti-objetivos (seria fracasso mesmo funcionando)

- O Organizer passar a depender de internet para abrir ou marcar.
- Alguém sem a chave conseguir ler as listas, que incluem remédios.
- Perder ou desfazer marcações ao juntar app e widget.
- Exigir pagamento.
- Quebrar o alarme de descanso que já existe.

## Restrições

- O Organizer é um app web (PWA) e o iOS não oferece widgets para esse tipo de app. Os widgets precisam morar em outro app.
- O Scriptable não lê os dados do Organizer, e vice-versa. O encontro é no servidor.
- O iOS decide quando um widget atualiza sozinho. Uma marcação feita no app pode levar vários minutos para aparecer no widget. O toque no próprio widget o atualiza em seguida.
- Com o iPhone bloqueado, botões de widget só agem depois de desbloquear.
- Notificações exigem iOS 16.4+, o app aberto pelo ícone da Tela de Início e a permissão dada. O Scriptable com botões exige iOS 17+.
- O site é estático (GitHub Pages, sem etapa de build). O repositório é público: nenhuma chave entra no código.

## Abordagens consideradas

1. **Tudo pelo Scriptable, escolhida pelo usuário.** App gratuito da App Store, com botões que rodam sem abrir o app; guarda a chave no próprio iPhone. Os avisos saem como notificação do Organizer. Contra: instalar mais um app e colar um código.
2. **Scriptable + Calendário do iPhone.** A Agenda usaria o widget e os alertas da Apple. Contra: um compromisso novo pode demorar horas para aparecer.
3. **Widget no app do Claude.** Descartada: não há lugar seguro para a chave que protege os dados.
4. **App nativo da Apple.** Descartada: os dados ficariam só no aparelho, mas exige conta paga e refazer o app. O usuário aceitou guardar os dados num servidor.

## O que o usuário decidiu

- Widgets de Rotina (clicável), Água (minimalista: copos e quantidade ideal) e Agenda, na tela inicial e na de bloqueio.
- Avisos no dia, "na semana" e a 3 dias. "Na semana" foi lido como 7 dias antes, dito ao usuário e não corrigido até aqui.
- Os dados podem ficar num servidor só para isso.
- Tudo pelo Scriptable.
- Nomes das tarefas aparecem na tela de bloqueio.
- Construir tudo sem novas aprovações. Por isso o teste no iPhone (etapa 1) acontece com o widget pronto, e não antes dele.

## Como fica

### Tela inicial

```
ROTINA   2 de 5     ÁGUA  1,82 / 4 L
[x] Skin care       [x]910 [x]910 [ ]910
[x] Remédios        [ ]1 L [ ]1 L [ ]1 L
[ ] 11:00 Topiramato

AGENDA
Hoje    15:00  Dentista
Ter 29  09:00  Reunião
```

- Tamanhos: pequeno, médio e grande. Um único código serve aos três widgets; o campo **Parameter** do Scriptable diz qual é: `rotina`, `agua` ou `agenda`.
- **Rotina:** mantém a ordem do app, para as linhas não trocarem de lugar depois de um toque. Se não couber tudo, as já feitas cedem lugar e aparece "+2 tarefas". Atrasadas ficam em vermelho. Tudo feito: "Tudo feito hoje".
- **Água:** todos os copos cabem no médio e no grande (até 20, com quadrados menores quando forem muitos). No pequeno, até 6; havendo mais, os ainda não marcados vêm primeiro. Usa os mesmos textos do app ("910 ml", "1 L", "1,82 / 4 L"). Sem boneco.
- **Agenda:** próximos compromissos em ordem, com as cores do app (vermelho hoje, amarelo de 1 a 3 dias). Só leitura. Vazia: "Nenhum compromisso".
- **Dia:** Rotina e Água zeram à meia-noite. Se o widget ainda mostrar ontem quando for tocado, a marcação vale para o dia do toque.

### Tela de bloqueio

- Rotina: "2 de 5" e o nome das próximas tarefas (o usuário aceitou expor os nomes). Água: "1,82 / 4 L". Agenda: o próximo compromisso.
- Marcar pela tela de bloqueio **não está garantido**: a documentação do Scriptable não confirma. A primeira etapa testa isso no iPhone. Se funcionar, a versão retangular da Água ganha um botão que marca o próximo copo e, na da Rotina, tocar no nome da tarefa a marca. Se não, fica o resumo.

### Avisos da Agenda

| Quando | Hora | Texto |
|---|---|---|
| 7 dias antes | 09:00 | "Em 7 dias: Dentista" · "Sáb 02/01 às 15:00" |
| 3 dias antes | 09:00 | "Em 3 dias: Dentista" · "Sáb 02/01 às 15:00" |
| No dia | 08:00 | "Hoje: Dentista" · "15:00" |

- Compromisso antes das 09:00: o aviso do dia sai 1 hora antes dele.
- Compromisso criado em cima da hora: só saem os avisos que ainda estão no futuro.
- Editar ou excluir um compromisso refaz ou cancela os avisos dele.
- Vale o fuso do iPhone na última abertura do app.
- Tocar no aviso abre o Organizer na Agenda.
- Avisos ligados ou desligados é uma escolha própria, separada da permissão do iPhone. A Agenda mostra "Ativar avisos" sempre que estiverem desligados. Quem já ativou o alarme de descanso também precisa tocar nele uma vez, mas o iPhone não pede a permissão de novo.
- Avisos e widgets são independentes: ativar só os avisos cria a chave e a sincronização, sem exigir o Scriptable. Conectar só os widgets não liga os avisos.
- Nada sai do iPhone antes de o usuário ativar um dos dois.

### Conectar os widgets

1. No fim da aba Rotina, um botão discreto **Widgets** abre uma tela com o passo a passo.
2. "Copiar código" copia o script do widget. "Copiar chave" copia a chave.
3. No Scriptable, criar um script, colar o código e executá-lo uma vez. Ele pede a chave, guarda no Keychain do iPhone e confirma que conectou.
4. Adicionar os widgets, escolher o script, pôr "Run Script" em **When Interacting** e preencher **Parameter**.

A mesma tela tem "Desconectar", que apaga tudo do servidor, desliga os avisos da Agenda e pede confirmação antes. Sem internet, não desconecta: avisa que precisa de conexão e mantém a chave, para os dados não ficarem no servidor sem forma de apagar.

## Como funciona por dentro

### Servidor

Amplia o Cloudflare Worker que já existe (`worker/`), no plano gratuito. O `RestTimer` e as rotas `/schedule` e `/cancel` não mudam.

- Novo Durable Object `Organizer`, um por chave, com migração `v2`. O nome do objeto é o SHA-256 da chave; a chave em si não é guardada.
- A chave tem 32 bytes aleatórios, criada no app quando o usuário ativa widgets ou avisos. Vai no cabeçalho `Authorization: Bearer`, nunca no endereço, e nunca aparece em log.
- Rotas, todas `POST` com JSON:
  - `/sync` (app): envia listas, meta, fuso, avisos ligados ou não, inscrição de push e marcações; recebe as marcações do servidor. É a única que cria um espaço novo e exige a origem do site.
  - `/state` (widget): devolve listas, meta e marcações do dia pedido.
  - `/mark` (widget): recebe `{ day, kind: "rotina" | "agua", id, on, at }` e devolve o mesmo que `/state`.
  - `/disconnect` (app): apaga tudo.
- Chave desconhecida em `/state` e `/mark` recebe 404. Corpo limitado a 64 KB; o servidor valida os campos com as mesmas regras do app.
- Guarda: tarefas, copos, meta, compromissos futuros, marcações dos últimos 30 dias, fuso e inscrição de push. Fotos e treinos não saem do iPhone.
- Um espaço sem uso por 90 dias é apagado. Conta como uso qualquer chamada do app ou do widget. Se houver compromisso com aviso pendente, a limpeza espera até 90 dias depois do último compromisso.

### Juntar app e widget

- **Listas, meta e compromissos:** só o app edita, então a versão do app vale.
- **Marcações:** cada uma leva `{ on, at }`. Vence a mais recente, item por item. Desmarcar também é registrado, para uma marcação antiga não voltar. Horário no futuro é tratado como o horário do servidor.
- O app sincroniza ao abrir, ao voltar para a tela e logo após cada mudança. Continua gravando primeiro no aparelho; sem internet, a mudança fica pendente e vai na próxima vez.
- O formato atual das marcações no aparelho é mantido. Os horários ficam em chaves novas, então quem nunca conectar não percebe diferença. Na primeira conexão, as marcações de hoje já existentes sobem com o horário daquele momento.
- Ao receber marcações novas, a aba aberta redesenha, exceto durante uma edição.

### Widget

- Um arquivo `widget/organizer.js`, publicado junto do site para o botão "Copiar código" buscar. Não contém chave.
- Toques usam `setAction()` nas pilhas do Scriptable, para o quadrado e o texto inteiros serem tocáveis. Se não funcionar no aparelho, usar `addToggle`.
- Pede atualização em 15 minutos ou na próxima meia-noite, o que vier antes.
- Sem internet, mostra os últimos dados com "sem conexão". Um toque sem internet não marca nada, e o widget deixa isso visível.
- Chave inválida ou desconectada: "Abra o Organizer e conecte de novo".

### Notificações

- O objeto `Organizer` usa um único alarme, sempre para o próximo evento (aviso ou limpeza), e recalcula depois de cada disparo ou sincronização.
- Cada aviso enviado fica registrado por compromisso, data, horário e tipo, para não repetir numa nova tentativa.
- O texto vai no push com a criptografia padrão (`aes128gcm`, RFC 8291), que a Apple não consegue ler. O app passa a enviar também as chaves públicas da inscrição (`p256dh`, `auth`).
- `sw.js`: push com texto mostra o texto; push vazio continua sendo "Descanso acabou".
- Push com validade de 12 horas, para chegar mesmo se o iPhone estiver desligado de manhã. Se a inscrição deixar de existir (404 ou 410), ela é removida e o app volta a mostrar "Ativar avisos".

## Privacidade

O README hoje diz que nada sai do aparelho. Isso passa a valer só para quem não ativar widgets ou avisos. O texto será corrigido na mesma entrega, dizendo o que é guardado, onde e como apagar. A conexão é criptografada, mas os dados ficam legíveis para quem administra a conta Cloudflare, que é a do próprio usuário.

## Etapas

1. **Teste no iPhone:** um script de exemplo, sem dados reais e sem servidor, para confirmar os toques na tela inicial e na de bloqueio. Exige iOS 17 ou mais novo. Se os toques não funcionarem na tela inicial, o trabalho dos widgets para e o caminho é revisto com o usuário; os avisos seguem mesmo assim.
2. **Servidor e sincronização.**
3. **Avisos da Agenda.**
4. **Widgets e tela de conexão.**

O servidor é publicado antes do app. Publicar exige acesso à conta Cloudflare do usuário; o passo a passo vai junto da entrega.

## Como verificar

- Testes automáticos: junção de marcações, cálculo dos horários de aviso (fuso, virada de ano, compromisso cedo), validação, criptografia do push e service worker. Os testes atuais continuam passando.
- Navegador: conectar, marcar offline, voltar a ficar online e desconectar.
- No iPhone, com o usuário: marcar pelo widget e ver no app, o inverso, a virada do dia, um aviso real e o alarme de descanso.

## Decisões do Claude (podem mudar)

- Horários dos avisos: 09:00 para 7 e 3 dias, 08:00 no dia.
- Botão Widgets no fim da aba Rotina.
- Marcações guardadas por 30 dias e limpeza após 90 dias sem uso, sem cortar avisos pendentes.
- Avisos com botão próprio para ligar, e desconectar só com internet.

## Deixado para quem constrói

- Medidas, fontes e quantas linhas cabem em cada tamanho, seguindo as cores do app no claro e no escuro.
- Nomes internos, organização dos módulos e tempo de espera entre envios.
