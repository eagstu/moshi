# Changelog

Todas as mudanças notáveis do Moshi são documentadas aqui.

- **Idiomas / Languages / भाषाएँ:** [Português](CHANGELOG.md) · [English](CHANGELOG.en.md) · [हिन्दी](CHANGELOG.hi.md)

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e o projeto segue [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.0.9-beta] — 2026-12-06

### Corrigido

- **Causa raiz da instabilidade encontrada e eliminada**: o `ensureShell` registrava a espera pelo snapshot de terminais **depois** que o servidor já o tinha enviado — a espera estourava em 10 s e o Moshi mandava `create`, criando um **terminal esporão** a cada conexão. Em pods hibernando (backend dormindo), esse `create` derrubava a conexão com código 1005, sempre ~10-15 s depois de conectar — era a queda “extremamente rápida”. Agora o estado atual dos terminais é verificado antes de esperar: conexão em ~4 s, sem terminal esporão, sem queda. Validado contra o sshx.io real: conexão viva por mais de 45 s com comandos executando (antes morria em 10 s).
- **Ping de aplicação removido**: o `ping` periódico via mensagem de aplicação não é necessário (o ping de protocolo WebSocket já mantém tudo vivo) e versões antigas do servidor podem não conhecê-lo.
- **Ctrl+X dentro do nano funciona**: teclas digitadas enquanto a conexão estava caindo eram descartadas em silêncio. Agora o attach **segura as teclas em um buffer** (até 64 KB) e entrega tudo assim que reconecta.

### Adicionado

- **Resincronização de tela no attach**: após reconectar, a tela é limpa e o terminal é rebaixado do início — o nano/vim e outros programas de tela cheia redesenham corretamente, sem tela corrompida.
- **`moshi <url> --shell <n>`**: anexa a um terminal específico da sessão (ex.: `--shell 1`), em vez de sempre pegar o mais recente. O attach também mostra a lista de terminais disponíveis no aviso de conexão.

## [0.0.8-beta] — 2026-12-06

### Corrigido

- **Aviso de atualização demorava a aparecer**: a cópia antiga cacheava a resposta "sem atualização" por **30 minutos** — quem checou antes do push propagar na CDN do GitHub (~5 min) ficava sem o aviso amarelo por meia hora, mesmo com versão nova publicada. Agora o cache local dura **5 minutos** e a checagem usa cache-buster na URL, ignorando o cache da CDN — o aviso aparece em poucos minutos após o lançamento.

## [0.0.7-beta] — 2026-12-06

### Sobre esta versão

- **Versão de teste (pré-release)**: não há mudanças de código — a 0.0.7-beta é idêntica à 0.0.6, lançada para consolidar tudo que foi construído desde a 0.0.3 e validar em sessões reais antes da próxima versão estável.
- Quem está na 0.0.6 (ou anterior) receberá o aviso amarelo `An update is available! Install v0.07-beta with moshi update` em qualquer comando — basta rodar `moshi update`.

### O que validar

- **Estabilizador**: derrubar a rede (ou deixar a conexão ociosa) e conferir que o Moshi reconecta sozinho e continua executando comandos, sem duplicar a saída antiga do terminal.
- **Conexão persistente automática**: encadear vários comandos na mesma sessão e conferir que só a primeira conexão é aberta; depois `moshi close <url>` (ou `moshi close` para todas) para encerrar na hora.
- **Ctrl+C no attach**: primeiro Ctrl+C vai ao terminal remoto; dois seguidos (menos de 1 s) encerram o Moshi. Ctrl+] também sai.
- **Aviso de atualização**: verificar que o aviso amarelo aparece em toda invocação — ajuda, comandos e erros.

## [0.0.6] — 2026-12-06

### Corrigido

- **Aviso de atualização em toda invocação**: antes, a checagem só rodava quando a URL era válida — `moshi --new`, `moshi --help`, `moshi --name X` (sem URL) ou erros de URL saíam sem o aviso. Agora o check roda no início de **toda** execução do Moshi e o aviso aparece em todas as saídas: ajuda, erros, comandos e fechamento da conexão.

## [0.0.5] — 2026-12-06

### Adicionado

- **Comando `moshi close <url>`**: encerra na hora a conexão persistente (daemon) da sessão. `moshi close` sem URL encerra **todas** as conexões persistentes locais — fim da sensação de "processo que não fecha".
- **Saída pelo Ctrl+C no attach**: o primeiro Ctrl+C continua indo ao terminal remoto (interrompe comandos lá dentro); apertar **duas vezes seguidas** (menos de 1 s entre elas) encerra o Moshi. Ctrl+] continua funcionando.
- **Ctrl+C encerra os comandos na hora**: nos modos exec/script/list, o SIGINT agora sai imediatamente com código 130.

## [0.0.4] — 2026-12-06

### Adicionado

- **Estabilizador de conexão**: keepalive duplo (ping de aplicação a cada 10 s e ping de protocolo WebSocket a cada 15 s) com watchdog de pong — se não chegar resposta nem tráfego por 45 s, o socket morto é encerrado na hora para disparar a reconexão, em vez de ficar pendurado até o timeout.
- **Reconexão automática com backoff exponencial** (1 s, 2 s, 4 s… até 30 s, com jitter): o attach, o daemon da conexão persistente e os comandos exec sobrevivem a quedas de rede e voltam sozinhos. Ao reconectar, o Moshi ressincroniza as terminais subscritas **retomando do último offset recebido**, sem duplicar o backlog.
- Eventos `reconnecting`/`reconnected` na sessão; no modo attach o Moshi avisa em cinza quando cai e em verde claro quando volta.

## [0.0.3] — 2026-12-06

### Adicionado

- **Conexão persistente automática**: o primeiro comando de uma sessão mantém a conexão aberta em segundo plano (daemon local, socket/pipes nomeados) e os próximos comandos reutilizam a mesma conexão — sem reconectar a cada comando e **sem precisar de flag**. O daemon se encerra sozinho após 15 minutos ocioso (`MOSHI_DAEMON_IDLE`) ou quando a sessão fecha.
- **Aviso de atualização**: se houver versão nova no GitHub, todo comando mostra em amarelo `An update is available! Install v<versão> with moshi update` (checagem com cache de 30 minutos; `MOSHI_NO_UPDATE_CHECK=1` desativa).
- **Comando `moshi update`**: baixa e executa o instalador oficial (Linux/macOS/Termux via `install.sh`, Windows via `install.ps1`).
- Changelog documentado em três idiomas (Português, English, हिन्दी) com links entre eles.

### Removido

- Modo `--repl`: ficou redundante — o attach cobre o uso interativo e a conexão persistente agora é automática em todos os comandos.

### Alterado

- Opção `--no-daemon` para quem quiser o comportamento antigo (conecta, executa e sai).

## [0.0.2] — 2026-12-06

### Adicionado

- **Modo REPL persistente** (`moshi <url> --repl`): conecta **uma vez** e executa quantos comandos quiser na mesma conexão, sem reconectar a cada comando. A saída e o código de saída aparecem a cada linha; encerra com `sair`, `exit`, `quit` ou Ctrl+D. Ctrl+C envia SIGINT ao terminal remoto, como em um SSH de verdade. (Removido na 0.0.3.)
- `CHANGELOG.md`.

### Alterado

- **Identidade visual do CLI** alinhada com o instalador: cabeçalho `MOSHI v0.02` em branco/cinza, textos e etapas em cinza, destaques em verde claro, erros em vermelho e avisos em amarelo. Cores desativadas automaticamente quando a saída não é um terminal ou quando `NO_COLOR` está definido.
- **Marcador de fim de comando com nonce único** (`__MOSHI_<nonce>_DONE_<código>__`): cada execução gera um nonce próprio, então um marcador antigo que ainda esteja na tela (backlog do terminal) nunca é confundido com o resultado do comando atual — resolve saída antiga/vazia no modo exec sem precisar de `--new`.

## [0.0.1] — 2026-12-06

### Adicionado

- Cliente SSH para sessões [SSHX](https://sshx.io): implementa o protocolo completo do visualizador web (WebSocket + CBOR, Argon2id + AES-CTR) com toda a criptografia feita localmente.
- **Modo exec**: `moshi <url> "comando"` executa, mostra a saída e sai com o código de saída do comando remoto.
- **Modo attach**: `moshi <url>` anexa um terminal interativo; Ctrl+] desanexa.
- **Modo list**: `moshi --list <url>` mostra participantes, terminais e permissão de escrita.
- **Modo script**: `moshi --script <arq.sh>` executa um script inteiro.
- Opções `--new`, `--timeout`, `--name`, `--echo`.
- Suporte a senha de escrita via URL `#chave,senha`.
- Instalador automático para Linux, macOS e Termux (`install.sh`, usável com `curl ... | sh`) e para Windows (`install.ps1`), com verificação de Node.js 18+.
- Testes: 8 de criptografia + 9 de integração com um servidor SSHX simulado (loopback) que fala o protocolo real.
