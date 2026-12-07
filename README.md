# Moshi

**Cliente SSH para sessões [SSHX](https://sshx.io)** — você passa a URL da sessão e o Moshi conecta e executa comandos de verdade, direto do terminal.

O SSHX é um terminal colaborativo na web, com criptografia ponta a ponta. O Moshi implementa o mesmo protocolo do visualizador web (WebSocket + CBOR, Argon2id + AES-CTR), mas em linha de comando: em vez de abrir o navegador, você automatiza a sessão.

- **Idiomas / Languages / भाषाएँ:** [Português](README.md) · [English](README.en.md) · [हिन्दी](README.hi.md)

---

## Sumário

- [Instalação](#instalação)
  - [Linux, macOS e Termux (uma linha)](#linux-macos-e-termux-uma-linha)
  - [Windows (PowerShell)](#windows-powershell)
  - [Instalação manual](#instalação-manual)
- [Uso](#uso)
- [Modos de operação](#modos-de-operação)
- [Conexão persistente](#conexão-persistente)
- [Atualizações](#atualizações)
- [Exemplos](#exemplos)
- [Opções](#opções)
- [Códigos de saída](#códigos-de-saída)
- [Como funciona](#como-funciona)
- [Permissões: leitura vs escrita](#permissões-leitura-vs-escrita)
- [Notas por plataforma](#notas-por-plataforma)
- [Solução de problemas](#solução-de-problemas)
- [Desinstalar](#desinstalar)
- [Desenvolvimento](#desenvolvimento)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Segurança e uso responsável](#segurança-e-uso-responsável)
- [Licença](#licença)

---

## Instalação

### Linux, macOS e Termux (uma linha)

```sh
curl -fsSL https://raw.githubusercontent.com/eagstu/moshi/main/install.sh | sh
```

Sem `curl`? Use `wget`:

```sh
wget -qO- https://raw.githubusercontent.com/eagstu/moshi/main/install.sh | sh
```

Ou baixe e execute:

```sh
curl -fsSL -o install.sh https://raw.githubusercontent.com/eagstu/moshi/main/install.sh
sh install.sh
```

O instalador:

1. Verifica o Node.js (versão 18 ou superior). Se não tiver, ele avisa em vermelho e encerra.
2. Baixa o código da versão mais recente direto do GitHub (tarball).
3. Instala as dependências com `npm install --omit=dev` (sem build nativo).
4. Cria o comando global `moshi` (symlink) num diretório do seu `PATH`.
5. Verifica a instalação rodando `moshi --help`.

Funciona em **Ubuntu, Debian, Alpine Linux, Termux (Android), macOS** e qualquer Unix com `sh`.

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1 | iex
```

Ou baixe e execute:

```powershell
Invoke-WebRequest -UseBasicParsing https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

O instalador do Windows instala em `%USERPROFILE%\.moshi`, cria o shim `moshi.cmd` e adiciona ao `PATH` do usuário. Abra um terminal novo depois de instalar.

### Instalação manual

Requisitos: [Node.js](https://nodejs.org) 18+.

```sh
git clone https://github.com/eagstu/moshi.git
cd moshi
npm install --omit=dev
node bin/moshi.js --help
```

Para ter o comando `moshi` global, crie um symlink em algum diretório do `PATH`:

```sh
ln -s "$PWD/bin/moshi.js" /usr/local/bin/moshi   # Linux/macOS (com sudo)
ln -s "$PWD/bin/moshi.js" "$PREFIX/bin/moshi"    # Termux
```

---

## Uso

```
moshi <url> [comando] [opções]
```

A URL é a mesma que você abre no navegador, com a chave de criptografia depois do `#`:

```
https://sshx.io/s/XXXXXXXXX#CHAVE
```

Se a sessão foi criada com senha de escrita, use:

```
https://sshx.io/s/XXXXXXXXX#CHAVE,senhaDeEscrita
```

## Modos de operação

| Modo | Como | O que faz |
|---|---|---|
| **Exec** | `moshi <url> "comando"` | Executa um comando, imprime a saída e sai com o código de saída do comando. |
| **Attach** | `moshi <url>` (sem comando) | Sessão interativa no terminal, como um SSH de verdade. `Ctrl+]` ou Ctrl+C duas vezes para sair. |
| **List** | `moshi --list <url>` | Mostra participantes, shells abertas e se você tem permissão de escrita. |
| **Script** | `moshi --script <url>` | Imprime apenas a saída bruta do comando, sem moldura — ideal para pipes. |
| **Close** | `moshi close <url>` | Encerra a conexão persistente da sessão (ou todas, sem URL). |
| **Update** | `moshi update` | Atualiza o Moshi para a última versão. |

## Conexão persistente

A conexão é **persistente por padrão, sem nenhuma flag**: o primeiro comando de uma sessão mantém a conexão aberta em segundo plano (um pequeno daemon local, acessado por socket/pipes nomeados) e os próximos comandos reutilizam a mesma conexão — sem novo handshake e sem reconectar a cada comando.

```sh
moshi "$URL" "uname -a"   # conecta e mantém a sessão aberta
moshi "$URL" "df -h"      # reutiliza a mesma conexão, instantâneo
moshi "$URL" "uptime"     # idem
```

O daemon se encerra sozinho após 15 minutos sem uso (ajustável com `MOSHI_DAEMON_IDLE`, em ms) ou quando a sessão fecha. Para encerrá-lo manualmente:

```sh
moshi close "https://sshx.io/s/…#CHAVE"   # encerra a conexão dessa sessão
moshi close                                # encerra todas as conexões persistentes
```

Para o comportamento antigo (conecta, executa e sai), use `--no-daemon` ou a variável `MOSHI_NO_DAEMON=1`.

### Estabilizador

A conexão vem com um estabilizador embutido, ativo em todos os modos:

- **Keepalive duplo** — ping de aplicação a cada 10 s e ping de protocolo WebSocket a cada 15 s, para não deixar a conexão morrer em NATs, proxies e redes móveis.
- **Watchdog de pong** — se não chegar resposta nem tráfego por 45 s, o socket morto é encerrado na hora, em vez de ficar pendurado.
- **Reconexão automática** — backoff exponencial (1 s, 2 s, 4 s… até 30 s) até a conexão voltar. No attach, o Moshi avisa em cinza quando cai e em verde claro quando reconecta.
- **Ressincronização sem duplicação** — ao reconectar, o fluxo do terminal retoma do último byte recebido, sem repetir o histórico.

## Atualizações

Se houver uma versão nova no GitHub, **qualquer invocação** mostra o aviso em amarelo antes de sair — comandos, `moshi --help`, até erros de URL:

```
An update is available! Install v0.03 with moshi update
```

Para atualizar:

```sh
moshi update
```

Ele baixa e executa o instalador oficial (`install.sh` no Linux/macOS/Termux, `install.ps1` no Windows). A checagem tem cache local de 30 minutos e nunca trava os comandos; para desativar, use `MOSHI_NO_UPDATE_CHECK=1`.

## Exemplos

Executar um comando e sair:

```sh
moshi "https://sshx.io/s/uKi8o30QrW#CHAVE" "uname -a"
```

Pegar o código de saída do comando remoto:

```sh
moshi "https://sshx.io/s/…#CHAVE" "grep root /etc/passwd"
echo $?   # 0 se encontrou, 1 se não
```

Criar um terminal novo e limpo antes de executar (ignora o backlog da tela atual):

```sh
moshi --new "https://sshx.io/s/…#CHAVE" "df -h"
```

Encadear em scripts:

```sh
moshi --script "$URL" "nginx -t" && moshi --script "$URL" "systemctl reload nginx"
```

Sessão interativa:

```sh
moshi "https://sshx.io/s/…#CHAVE"
```

Vários comandos reaproveitando a mesma conexão:

```sh
moshi "$URL" "uname -a"
moshi "$URL" "df -h"
```

Inspecionar a sessão:

```sh
moshi --list "https://sshx.io/s/…#CHAVE"
```

## Opções

| Opção | Descrição |
|---|---|
| `<url>` | URL da sessão SSHX (obrigatória, posicional). |
| `[comando]` | Comando a executar. Sem comando, entra no modo attach. |
| `--new` | Cria um terminal novo e limpo antes de executar o comando. |
| `--shell <n>` | Usa um terminal específico da sessão (ex.: `--shell 1`). No attach, anexa ao terminal escolhido. |
| `--no-daemon` | Desativa a conexão persistente (conecta, executa e sai). |
| `--script` | Saída bruta, sem moldura (para usar em pipelines). |
| `--list` | Lista usuários e shells da sessão, sem executar nada. |
| `--timeout <ms>` | Tempo limite por comando em milissegundos (padrão: 30000). |
| `--name <nome>` | Nome do participante mostrado aos outros usuários. |
| `--echo` | Repete o comando executado na saída. |
| `--help` | Ajuda. |

## Códigos de saída

| Código | Significado |
|---|---|
| `0` | Comando executado e saiu com sucesso. |
| `1`–`255` | Código de saída do próprio comando remoto. |
| `2` | Erro do Moshi: URL inválida, chave errada, timeout, sem permissão de escrita, rede. |

Com isso você pode usar o Moshi diretamente em `if`, `&&` e pipelines.

## Como funciona

O Moshi fala o mesmo protocolo do visualizador web do SSHX:

1. **Parse da URL** — extrai host, id da sessão e a chave (derivada do fragmento `#`, que nunca sai do seu cliente para o servidor).
2. **Derivação da chave** — Argon2id (memória 19 MiB, 2 iterações, paralelismo 1, hash de 16 bytes) transforma a chave em uma chave AES-128.
3. **WebSocket + CBOR** — conecta em `wss://host/api/s/<id>` e troca mensagens binárias CBOR: `hello`, `authenticate`, `users`, `shells`, `create`, `subscribe`, `data`, etc.
4. **Criptografia de fluxo** — a saída e a entrada dos terminais são cifradas com AES-CTR, com IV derivado do id do stream (`0x100000000 | sid` para saída, `0x200000000 | sid` para entrada) e do offset do byte.
5. **Execução** — o comando é embrulhado num bloco `( … )` seguido de um marcador `__MOSHI_DONE_<código>__` ecoado pelo shell; o Moshi lê o fluxo até o marcador para saber exatamente quando o comando terminou e com qual código.

Toda a criptografia é feita localmente; o servidor SSHX só vê bytes cifrados. As dependências (`ws`, `cbor-x`, `hash-wasm`) são puras em JS/WASM — nada de compilação nativa.

## Permissões: leitura vs escrita

- Uma URL SSHX **com** fragmento `#chave` tem acesso de leitura e, por padrão, de escrita: dá para criar terminais e digitar comandos.
- Se o dono da sessão ativou senha de escrita, a URL precisa do formato `#chave,senhaDeEscrita`. Sem a senha, o Moshi consegue ler, mas `create` e `data` são recusados pelo servidor (`sessão somente leitura`).
- O Moshi nunca altera nem apaga terminais que ele não criou (a não ser no fluxo normal de escrita que você pede).

## Notas por plataforma

| Plataforma | Observações |
|---|---|
| **Ubuntu / Debian** | Instale o Node com `apt install nodejs npm` (ou via NodeSource para 18+). Instalador padrão com `curl`. |
| **Alpine Linux** | `apk add nodejs npm` e `apk add curl` se necessário. Tudo em JS/WASM, sem problemas de `musl`/`glibc`, sem `python`/`gcc`. |
| **Termux (Android)** | `pkg install nodejs` e `pkg install curl`. O instalador detecta `$TERMUX_PREFIX` e cria o symlink em `$PREFIX/bin`. Sem compilação nativa, então não precisa de `build-essential`. |
| **Windows** | PowerShell 5.1+ (padrão do Windows 10/11). Node 18+ para Windows. O shim é um `moshi.cmd` no `PATH` do usuário. |
| **macOS** | Instale o Node com [Homebrew](https://brew.sh) (`brew install node`) ou o instalador oficial. O instalador via `curl` funciona direto. |

## Solução de problemas

| Problema | Causa e solução |
|---|---|
| `chave de criptografia inválida` | A parte depois do `#` está errada ou incompleta. Copie a URL inteira, incluindo o fragmento. |
| `sessão somente leitura` | A sessão exige senha de escrita. Use `#chave,senha` na URL. |
| `timeout` esgotado | O comando demorou mais que o limite. Aumente com `--timeout 120000`. |
| Saída antiga no exec | Resolvido na v0.02 (marcador com nonce único). Atualize o Moshi; se a tela tiver muito histórico, `--new` abre um terminal limpo. |
| `moshi: command not found` | O diretório do symlink não está no `PATH`. Veja o aviso do instalador ou refaça a instalação manual. |
| Instalador dá 404 | Verifique a URL do `raw.githubusercontent.com` e sua conexão. |
| `Node.js >= 18 é necessário` | Atualize o Node em [nodejs.org](https://nodejs.org) ou pelo gerenciador de pacotes da sua distro. |
| Erro de rede / ECONNREFUSED | Host, proxy ou firewall bloqueando `wss://`. Teste abrir a sessão no navegador na mesma rede. |
| Comando devolvendo saída estranha com o daemon | Rode uma vez com `--no-daemon` para isolar o problema, ou encerre o daemon aguardando 15 minutos. |
| Conexão caindo toda hora | O estabilizador reconecta sozinho (veja `reconectando…` no attach). Se cair em loop, verifique a rede/proxy entre você e o servidor SSHX. |
| "O processo do Moshi não fecha" | O que fica rodando é o daemon da conexão persistente (em segundo plano, sem terminal). Feche com `moshi close <url>` ou `moshi close`. |
| Ctrl+C não sai do attach | No attach, o primeiro Ctrl+C vai ao terminal remoto (interrompe o comando de lá). Aperte Ctrl+C **duas vezes** seguidas, ou use Ctrl+]. |

## Desinstalar

```sh
rm -rf "$HOME/.moshi"
rm -f "$(command -v moshi)"        # Linux/macOS/Termux
```

No Windows:

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.moshi"
```

E remova a entrada `%USERPROFILE%\.moshi\bin` do `PATH` do usuário, se quiser.

## Desenvolvimento

```sh
git clone https://github.com/eagstu/moshi.git
cd moshi
npm install
npm test
```

Os testes usam o runner nativo do Node (`node --test`) e sobem um **servidor SSHX mock** local (loopback) que fala o protocolo real com a mesma criptografia: 19 testes entre criptografia e integração (queda de conexão, reconexão automática e encerramento do daemon incluídos).

As mudanças de cada versão estão no changelog, em três idiomas: [Português](CHANGELOG.md) · [English](CHANGELOG.en.md) · [हिन्दी](CHANGELOG.hi.md).

## Estrutura do projeto

```
moshi/
├── bin/
│   ├── moshi.js          CLI
│   └── moshi-daemon.js   Processo da conexão persistente
├── lib/
│   ├── crypto.js         Argon2id + AES-CTR (streams de entrada/saída)
│   ├── url.js            Parser de URLs SSHX
│   ├── session.js        WebSocket, CBOR, shells, subscribe
│   ├── exec.js           Execução de comandos com marcador de fim
│   ├── daemon.js         Conexão persistente automática (daemon local)
│   ├── attach.js         Modo interativo (raw stdin)
│   ├── update.js         Checagem de atualização e `moshi update`
│   └── style.js          Cores e identidade visual do CLI
├── test/
│   ├── mock-server.js    Servidor SSHX falso (protocolo real)
│   ├── crypto.test.js
│   └── integration.test.js
├── install.sh            Instalador Linux/macOS/Termux
├── install.ps1           Instalador Windows
├── CHANGELOG.md          Mudanças por versão (pt/en/hi)
└── package.json
```

## Segurança e uso responsável

- Toda criptografia é feita localmente. Nada é enviado a terceiros.
- Use o Moshi **apenas em sessões suas ou com autorização explícita do dono**. Executar comandos em sessões alheias sem permissão é invasão de sistema.
- A URL completa (com `#chave`) é a credencial da sessão: trate como senha. Quem tem a chave lê e escreve na sessão.

## Licença

[MIT](LICENSE)
