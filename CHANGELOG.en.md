# Changelog

All notable changes to Moshi are documented here.

- **Languages / Idiomas / भाषाएँ:** [Português](CHANGELOG.md) · [English](CHANGELOG.en.md) · [हिन्दी](CHANGELOG.hi.md)

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project follows [Semantic Versioning](https://semver.org/).

## [0.0.9-beta] — 2026-12-06

### Fixed

- **Root cause of the instability found and eliminated**: `ensureShell` registered its wait for the shells snapshot **after** the server had already sent it — the wait timed out after 10 s and Moshi sent `create`, spawning a **spurious terminal** on every connection. On hibernating pods (backend asleep), that `create` killed the connection with code 1005, always ~10-15 s after connecting — that was the “extremely fast” drop. The current terminal state is now checked before waiting: connects in ~4 s, no spurious terminal, no drop. Validated against real sshx.io: connection alive past 45 s with commands running (it used to die at 10 s).
- **Application-level ping removed**: the periodic `ping` application message is unnecessary (the WebSocket protocol ping already keeps everything alive) and older server versions may not know it.
- **Ctrl+X inside nano works**: keystrokes typed while the connection was dropping were silently discarded. Attach now **holds keys in a buffer** (up to 64 KB) and delivers everything once reconnected.

### Added

- **Screen resync in attach**: after reconnecting, the screen is cleared and the terminal is re-downloaded from the start — nano/vim and other full-screen programs redraw correctly, with no corrupted display.
- **`moshi <url> --shell <n>`**: attaches to a specific session terminal (e.g. `--shell 1`) instead of always taking the most recent one. Attach also shows the list of available terminals in the connection notice.

## [0.0.8-beta] — 2026-12-06

### Fixed

- **Update notice appeared late**: the old build cached the "no update" answer for **30 minutes** — anyone who checked before the push propagated to GitHub's CDN (~5 min) went half an hour without the yellow notice, even with a new version published. The local cache now lasts **5 minutes** and the check uses a cache-buster in the URL, bypassing the CDN cache — the notice appears within minutes of a release.

## [0.0.7-beta] — 2026-12-06

### About this version

- **Test version (pre-release)**: no code changes — 0.0.7-beta is identical to 0.0.6, released to consolidate everything built since 0.0.3 and validate it against real sessions before the next stable version.
- Anyone on 0.0.6 (or older) will see the yellow notice `An update is available! Install v0.07-beta with moshi update` on any command — just run `moshi update`.

### What to validate

- **Connection stabilizer**: drop the network (or leave the connection idle) and confirm that Moshi reconnects on its own and keeps running commands, without duplicating old terminal output.
- **Automatic persistent connection**: chain several commands in the same session and confirm only the first connection is opened; then `moshi close <url>` (or `moshi close` for all) to stop it instantly.
- **Ctrl+C in attach**: the first Ctrl+C goes to the remote terminal; two in a row (under 1 s) quit Moshi. Ctrl+] also exits.
- **Update notice**: confirm the yellow notice appears on every invocation — help, commands and errors.

## [0.0.6] — 2026-12-06

### Fixed

- **Update notice on every invocation**: the check used to run only when the URL was valid — `moshi --new`, `moshi --help`, `moshi --name X` (no URL) or URL errors exited without the notice. The check now runs at the start of **every** Moshi execution and the notice shows on all exits: help, errors, commands and connection close.

## [0.0.5] — 2026-12-06

### Added

- **`moshi close <url>` command**: instantly stops the session's persistent connection (daemon). `moshi close` without a URL stops **all** local persistent connections — no more "process that won't close".
- **Ctrl+C exit in attach**: the first Ctrl+C still goes to the remote terminal (interrupts commands there); pressing it **twice in a row** (less than 1 s apart) exits Moshi. Ctrl+] still works.
- **Ctrl+C now stops commands immediately**: in exec/script/list modes, SIGINT exits right away with code 130.

## [0.0.4] — 2026-12-06

### Added

- **Connection stabilizer**: dual keepalive (application-level ping every 10 s and WebSocket protocol-level ping every 15 s) with a pong watchdog — if no response and no traffic arrives for 45 s, the dead socket is terminated right away to trigger reconnection, instead of hanging until timeout.
- **Automatic reconnection with exponential backoff** (1 s, 2 s, 4 s… up to 30 s, with jitter): attach, the persistent connection daemon and exec commands survive network drops and come back on their own. When reconnecting, Moshi resynchronizes the subscribed terminals **resuming from the last received offset**, without duplicating the backlog.
- `reconnecting`/`reconnected` session events; in attach mode Moshi prints a gray notice when the connection drops and a light green one when it comes back.

## [0.0.3] — 2026-12-06

### Added

- **Automatic persistent connection**: the first command of a session keeps the connection open in the background (local daemon via local socket/named pipes) and the following commands reuse the same connection — no reconnecting per command and **no flag needed**. The daemon exits by itself after 15 idle minutes (`MOSHI_DAEMON_IDLE`) or when the session closes.
- **Update notice**: if there is a new version on GitHub, every command shows in yellow `An update is available! Install v<version> with moshi update` (check with a 30-minute cache; `MOSHI_NO_UPDATE_CHECK=1` disables it).
- **`moshi update` command**: downloads and runs the official installer (Linux/macOS/Termux via `install.sh`, Windows via `install.ps1`).
- Changelog documented in three languages (Português, English, हिन्दी) with links between them.

### Removed

- `--repl` mode: it became redundant — attach covers interactive use and the persistent connection is now automatic in every command.

### Changed

- `--no-daemon` option for those who want the old behavior (connect, run and exit).

## [0.0.2] — 2026-12-06

### Added

- **Persistent REPL mode** (`moshi <url> --repl`): connects **once** and runs as many commands as you want on the same connection, without reconnecting per command. Output and exit code are shown for each line; exits with `sair`, `exit`, `quit` or Ctrl+D. Ctrl+C sends SIGINT to the remote terminal, like a real SSH. (Removed in 0.0.3.)
- `CHANGELOG.md`.

### Changed

- **CLI visual identity** aligned with the installer: `MOSHI v0.02` header in white/gray, texts and steps in gray, highlights in light green, errors in red and warnings in yellow. Colors disabled automatically when the output is not a terminal or when `NO_COLOR` is set.
- **End-of-command marker with a unique nonce** (`__MOSHI_<nonce>_DONE_<code>__`): each run generates its own nonce, so an old marker still on screen (terminal backlog) is never mistaken for the current command's result — fixes stale/empty output in exec mode without needing `--new`.

## [0.0.1] — 2026-12-06

### Added

- SSH client for [SSHX](https://sshx.io) sessions: implements the complete web viewer protocol (WebSocket + CBOR, Argon2id + AES-CTR) with all cryptography done locally.
- **Exec mode**: `moshi <url> "command"` runs, shows the output and exits with the remote command's exit code.
- **Attach mode**: `moshi <url>` attaches an interactive terminal; Ctrl+] detaches.
- **List mode**: `moshi --list <url>` shows participants, terminals and write permission.
- **Script mode**: `moshi --script <file.sh>` runs a whole script.
- Options `--new`, `--timeout`, `--name`, `--echo`.
- Write password support via the `#key,password` URL.
- Automatic installer for Linux, macOS and Termux (`install.sh`, usable with `curl ... | sh`) and for Windows (`install.ps1`), with Node.js 18+ verification.
- Tests: 8 crypto + 9 integration with a simulated SSHX server (loopback) that speaks the real protocol.
