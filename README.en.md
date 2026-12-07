# Moshi

**SSH client for [SSHX](https://sshx.io) sessions** — you pass the session URL and Moshi connects and actually executes commands, straight from your terminal.

SSHX is a collaborative web terminal with end-to-end encryption. Moshi implements the same protocol as the web viewer (WebSocket + CBOR, Argon2id + AES-CTR), but on the command line: instead of opening the browser, you automate the session.

- **Languages / Idiomas / भाषाएँ:** [Português](README.md) · [English](README.en.md) · [हिन्दी](README.hi.md)

---

## Table of contents

- [Installation](#installation)
  - [Linux, macOS and Termux (one line)](#linux-macos-and-termux-one-line)
  - [Windows (PowerShell)](#windows-powershell)
  - [Manual installation](#manual-installation)
- [Usage](#usage)
- [Operating modes](#operating-modes)
- [Persistent connection](#persistent-connection)
- [Updates](#updates)
- [Examples](#examples)
- [Options](#options)
- [Exit codes](#exit-codes)
- [How it works](#how-it-works)
- [Permissions: read vs write](#permissions-read-vs-write)
- [Platform notes](#platform-notes)
- [Troubleshooting](#troubleshooting)
- [Uninstall](#uninstall)
- [Development](#development)
- [Project structure](#project-structure)
- [Security and responsible use](#security-and-responsible-use)
- [License](#license)

---

## Installation

### Linux, macOS and Termux (one line)

```sh
curl -fsSL https://raw.githubusercontent.com/eagstu/moshi/main/install.sh | sh
```

No `curl`? Use `wget`:

```sh
wget -qO- https://raw.githubusercontent.com/eagstu/moshi/main/install.sh | sh
```

Or download and run:

```sh
curl -fsSL -o install.sh https://raw.githubusercontent.com/eagstu/moshi/main/install.sh
sh install.sh
```

The installer:

1. Checks Node.js (version 18 or higher). If it is missing, it prints a red error and exits.
2. Downloads the latest release code straight from GitHub (tarball).
3. Installs dependencies with `npm install --omit=dev` (no native builds).
4. Creates the global `moshi` command (symlink) in a directory on your `PATH`.
5. Verifies the installation by running `moshi --help`.

Works on **Ubuntu, Debian, Alpine Linux, Termux (Android), macOS** and any Unix with `sh`.

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1 | iex
```

Or download and run:

```powershell
Invoke-WebRequest -UseBasicParsing https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

The Windows installer installs into `%USERPROFILE%\.moshi`, creates the `moshi.cmd` shim and adds it to your user `PATH`. Open a new terminal afterwards.

### Manual installation

Requirements: [Node.js](https://nodejs.org) 18+.

```sh
git clone https://github.com/eagstu/moshi.git
cd moshi
npm install --omit=dev
node bin/moshi.js --help
```

To get the global `moshi` command, create a symlink in some directory on your `PATH`:

```sh
ln -s "$PWD/bin/moshi.js" /usr/local/bin/moshi   # Linux/macOS (with sudo)
ln -s "$PWD/bin/moshi.js" "$PREFIX/bin/moshi"    # Termux
```

---

## Usage

```
moshi <url> [command] [options]
```

The URL is the same one you open in the browser, with the encryption key after the `#`:

```
https://sshx.io/s/XXXXXXXXX#KEY
```

If the session was created with a write password, use:

```
https://sshx.io/s/XXXXXXXXX#KEY,writePassword
```

## Operating modes

| Mode | How | What it does |
|---|---|---|
| **Exec** | `moshi <url> "command"` | Runs a command, prints its output and exits with the command's exit code. |
| **Attach** | `moshi <url>` (no command) | Interactive terminal session, like a real SSH. `Ctrl+]` or Ctrl+C twice to exit. |
| **List** | `moshi --list <url>` | Shows participants, open shells and whether you have write access. |
| **Script** | `moshi --script <url>` | Prints only the raw command output, no frame — ideal for pipes. |
| **Close** | `moshi close <url>` | Stops the session's persistent connection (or all of them, without URL). |
| **Update** | `moshi update` | Updates Moshi to the latest version. |

## Persistent connection

The connection is **persistent by default, with no flag**: the first command of a session keeps the connection open in the background (a small local daemon, reached via local socket/named pipes) and the following commands reuse the same connection — no new handshake, no reconnecting per command.

```sh
moshi "$URL" "uname -a"   # connects and keeps the session open
moshi "$URL" "df -h"      # reuses the same connection, instant
moshi "$URL" "uptime"     # same
```

The daemon exits by itself after 15 idle minutes (tunable with `MOSHI_DAEMON_IDLE`, in ms) or when the session closes. To stop it manually:

```sh
moshi close "https://sshx.io/s/…#KEY"   # stops this session's connection
moshi close                              # stops all persistent connections
```

For the old behavior (connect, run and exit), use `--no-daemon` or the `MOSHI_NO_DAEMON=1` variable.

### Stabilizer

Every mode ships with a built-in connection stabilizer:

- **Dual keepalive** — application-level ping every 10 s and WebSocket protocol-level ping every 15 s, so the connection doesn't die on NATs, proxies and mobile networks.
- **Pong watchdog** — if no response and no traffic arrive for 45 s, the dead socket is terminated right away instead of hanging.
- **Automatic reconnection** — exponential backoff (1 s, 2 s, 4 s… up to 30 s) until the connection comes back. In attach mode, Moshi prints a gray notice when it drops and a light green one when it reconnects.
- **Resync without duplication** — on reconnect, the terminal stream resumes from the last received byte, without repeating the history.

## Updates

If there is a new version on GitHub, **every invocation** shows the yellow notice before exiting — commands, `moshi --help`, even URL errors:

```
An update is available! Install v0.03 with moshi update
```

To update:

```sh
moshi update
```

It downloads and runs the official installer (`install.sh` on Linux/macOS/Termux, `install.ps1` on Windows). The check has a 30-minute local cache and never blocks commands; to disable it, set `MOSHI_NO_UPDATE_CHECK=1`.

## Examples

Run a command and exit:

```sh
moshi "https://sshx.io/s/uKi8o30QrW#KEY" "uname -a"
```

Capture the remote command's exit code:

```sh
moshi "https://sshx.io/s/…#KEY" "grep root /etc/passwd"
echo $?   # 0 if found, 1 if not
```

Create a clean terminal before running (ignores the current screen backlog):

```sh
moshi --new "https://sshx.io/s/…#KEY" "df -h"
```

Chain in scripts:

```sh
moshi --script "$URL" "nginx -t" && moshi --script "$URL" "systemctl reload nginx"
```

Interactive session:

```sh
moshi "https://sshx.io/s/…#KEY"
```

Several commands reusing the same connection:

```sh
moshi "$URL" "uname -a"
moshi "$URL" "df -h"
```

Inspect the session:

```sh
moshi --list "https://sshx.io/s/…#KEY"
```

## Options

| Option | Description |
|---|---|
| `<url>` | SSHX session URL (required, positional). |
| `[command]` | Command to run. Without a command, enters attach mode. |
| `--new` | Creates a new clean terminal before running the command. |
| `--shell <n>` | Uses a specific session terminal (e.g. `--shell 1`). In attach mode, attaches to the chosen terminal. |
| `--no-daemon` | Disables the persistent connection (connect, run and exit). |
| `--script` | Raw output, no frame (for pipelines). |
| `--list` | Lists session users and shells without running anything. |
| `--timeout <ms>` | Per-command timeout in milliseconds (default: 30000). |
| `--name <name>` | Participant name shown to other users. |
| `--echo` | Echoes the executed command into the output. |
| `--help` | Help. |

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Command executed and exited successfully. |
| `1`–`255` | The remote command's own exit code. |
| `2` | Moshi error: invalid URL, wrong key, timeout, no write access, network. |

This means you can use Moshi directly in `if`, `&&` and pipelines.

## How it works

Moshi speaks the same protocol as the SSHX web viewer:

1. **URL parsing** — extracts the host, session id and the key (derived from the `#` fragment, which never leaves your client towards the server).
2. **Key derivation** — Argon2id (19 MiB memory, 2 iterations, parallelism 1, 16-byte hash) turns the key into an AES-128 key.
3. **WebSocket + CBOR** — connects to `wss://host/api/s/<id>` and exchanges binary CBOR messages: `hello`, `authenticate`, `users`, `shells`, `create`, `subscribe`, `data`, etc.
4. **Stream encryption** — terminal output and input are encrypted with AES-CTR, with an IV derived from the stream id (`0x100000000 | sid` for output, `0x200000000 | sid` for input) and the byte offset.
5. **Execution** — the command is wrapped in a `( … )` block followed by a `__MOSHI_DONE_<code>__` marker echoed by the shell; Moshi reads the stream until the marker to know exactly when the command finished and with which code.

All cryptography happens locally; the SSHX server only sees encrypted bytes. The dependencies (`ws`, `cbor-x`, `hash-wasm`) are pure JS/WASM — no native compilation.

## Permissions: read vs write

- An SSHX URL **with** the `#key` fragment has read access and, by default, write access: you can create terminals and type commands.
- If the session owner enabled a write password, the URL needs the `#key,writePassword` format. Without the password, Moshi can read, but `create` and `data` are rejected by the server (`read-only session`).
- Moshi never modifies or deletes terminals it did not create (except in the normal write flow you requested).

## Platform notes

| Platform | Notes |
|---|---|
| **Ubuntu / Debian** | Install Node with `apt install nodejs npm` (or via NodeSource for 18+). Standard installer with `curl`. |
| **Alpine Linux** | `apk add nodejs npm` and `apk add curl` if needed. Everything is JS/WASM, no `musl`/`glibc` issues, no `python`/`gcc`. |
| **Termux (Android)** | `pkg install nodejs` and `pkg install curl`. The installer detects `$TERMUX_PREFIX` and creates the symlink in `$PREFIX/bin`. No native compilation, so no `build-essential` needed. |
| **Windows** | PowerShell 5.1+ (default on Windows 10/11). Node 18+ for Windows. The shim is a `moshi.cmd` on the user `PATH`. |
| **macOS** | Install Node with [Homebrew](https://brew.sh) (`brew install node`) or the official installer. The `curl` installer works directly. |

## Troubleshooting

| Problem | Cause and solution |
|---|---|
| `invalid encryption key` | The part after `#` is wrong or incomplete. Copy the whole URL, including the fragment. |
| `read-only session` | The session requires a write password. Use `#key,password` in the URL. |
| `timeout` exceeded | The command took longer than the limit. Increase it with `--timeout 120000`. |
| Stale output on exec | Fixed in v0.02 (per-command nonce marker). Update Moshi; if the screen has a long history, `--new` opens a clean terminal. |
| `moshi: command not found` | The symlink directory is not on your `PATH`. See the installer warning or redo the manual install. |
| Installer returns 404 | Check the `raw.githubusercontent.com` URL and your connection. |
| `Node.js >= 18 is required` | Update Node from [nodejs.org](https://nodejs.org) or your distro's package manager. |
| Network error / ECONNREFUSED | Host, proxy or firewall blocking `wss://`. Try opening the session in a browser on the same network. |
| Strange command output with the daemon | Run once with `--no-daemon` to isolate the problem, or kill the daemon by waiting 15 minutes. |
| Connection dropping all the time | The stabilizer reconnects on its own (see `reconnecting…` in attach). If it drops in a loop, check the network/proxy between you and the SSHX server. |
| "The Moshi process won't close" | What keeps running is the persistent connection daemon (in the background, no terminal). Stop it with `moshi close <url>` or `moshi close`. |
| Ctrl+C doesn't exit attach | In attach, the first Ctrl+C goes to the remote terminal (interrupts the command there). Press Ctrl+C **twice** in a row, or use Ctrl+]. |

## Uninstall

```sh
rm -rf "$HOME/.moshi"
rm -f "$(command -v moshi)"        # Linux/macOS/Termux
```

On Windows:

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.moshi"
```

And remove the `%USERPROFILE%\.moshi\bin` entry from your user `PATH` if you want.

## Development

```sh
git clone https://github.com/eagstu/moshi.git
cd moshi
npm install
npm test
```

Tests use Node's native runner (`node --test`) and spin up a local **mock SSHX server** (loopback) that speaks the real protocol with the same cryptography: 19 tests across crypto and integration (connection drop, automatic reconnection and daemon shutdown included).

Changes per version are documented in the changelog, in three languages: [Português](CHANGELOG.md) · [English](CHANGELOG.en.md) · [हिन्दी](CHANGELOG.hi.md).

## Project structure

```
moshi/
├── bin/
│   ├── moshi.js          CLI
│   └── moshi-daemon.js   Persistent connection process
├── lib/
│   ├── crypto.js         Argon2id + AES-CTR (input/output streams)
│   ├── url.js            SSHX URL parser
│   ├── session.js        WebSocket, CBOR, shells, subscribe
│   ├── exec.js           Command execution with end marker
│   ├── daemon.js         Automatic persistent connection (local daemon)
│   ├── attach.js         Interactive mode (raw stdin)
│   ├── update.js         Update check and `moshi update`
│   └── style.js          CLI colors and visual identity
├── test/
│   ├── mock-server.js    Fake SSHX server (real protocol)
│   ├── crypto.test.js
│   └── integration.test.js
├── install.sh            Linux/macOS/Termux installer
├── install.ps1           Windows installer
├── CHANGELOG.md          Changes per version (pt/en/hi)
└── package.json
```

## Security and responsible use

- All cryptography is done locally. Nothing is sent to third parties.
- Use Moshi **only on your own sessions or with the owner's explicit authorization**. Running commands on someone else's session without permission is a system intrusion.
- The full URL (with `#key`) is the session credential: treat it like a password. Whoever has the key can read and write to the session.

## License

[MIT](LICENSE)
