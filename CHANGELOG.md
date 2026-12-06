# Changelog

Todas as mudanças notáveis do Moshi são documentadas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e o projeto segue [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.0.2] — 2026-12-06

### Adicionado

- **Modo REPL persistente** (`moshi <url> --repl`): conecta **uma vez** e executa quantos comandos quiser na mesma conexão, sem reconectar a cada comando. A saída e o código de saída aparecem a cada linha; encerra com `sair`, `exit`, `quit` ou Ctrl+D. Ctrl+C envia SIGINT ao terminal remoto, como em um SSH de verdade.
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
