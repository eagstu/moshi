/**
 * Conexão persistente automática.
 *
 * O primeiro comando de uma sessão sobe um processo em segundo plano
 * (daemon) que mantém a conexão WebSocket aberta. Os próximos comandos
 * falam com o daemon por socket/pipes nomeados locais e reutilizam a mesma
 * conexão — sem novo handshake, sem reconectar a cada comando.
 *
 * O daemon se encerra sozinho após um tempo ocioso ou quando a sessão fecha.
 */
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { parseSshxUrl } from "./url.js";
import { connectSession } from "./session.js";
import { runCommand } from "./exec.js";

const IS_WINDOWS = process.platform === "win32";
const IDLE_MS = parseInt(process.env.MOSHI_DAEMON_IDLE || "", 10) || 15 * 60 * 1000;

export function daemonSocketPath(parsed) {
  const hash = crypto
    .createHash("sha256")
    .update(`${parsed.host}|${parsed.id}|${parsed.key}|${parsed.writePassword || ""}`)
    .digest("hex")
    .slice(0, 16);
  if (IS_WINDOWS) return `\\\\.\\pipe\\moshi-${hash}`;
  const home = process.env.MOSHI_HOME || path.join(os.homedir(), ".moshi");
  return path.join(home, "run", `${hash}.sock`);
}

function tryConnect(sockPath, timeoutMs = 600) {
  return new Promise((resolve) => {
    const sock = net.connect(sockPath);
    const timer = setTimeout(() => {
      sock.destroy();
      resolve(null);
    }, timeoutMs);
    sock.once("connect", () => {
      clearTimeout(timer);
      resolve(sock);
    });
    sock.once("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

function request(sock, payload) {
  return new Promise((resolve, reject) => {
    let buf = "";
    const cleanup = () => {
      sock.off("data", onData);
      sock.off("error", onErr);
      sock.off("close", onClose);
      sock.destroy();
    };
    const onData = (d) => {
      buf += d.toString("utf8");
      let idx;
      while ((idx = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.t === "done") {
          cleanup();
          resolve({ code: msg.code, output: msg.output || "" });
        } else if (msg.t === "err") {
          cleanup();
          reject(new Error(msg.message || "erro no daemon"));
        }
      }
    };
    const onErr = () => {
      cleanup();
      reject(new Error("a conexão persistente caiu"));
    };
    const onClose = () => {
      cleanup();
      reject(new Error("a conexão persistente caiu"));
    };
    sock.on("data", onData);
    sock.on("error", onErr);
    sock.on("close", onClose);
    sock.write(JSON.stringify(payload) + "\n");
  });
}

async function waitReady(sockPath, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const sock = await tryConnect(sockPath, 500);
    if (sock) return sock;
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
}

function startDaemon(parsed) {
  const entry = fileURLToPath(new URL("../bin/moshi-daemon.js", import.meta.url));
  const child = spawn(process.execPath, [entry, daemonSocketPath(parsed), parsed.pageUrl], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
}

/** Roda um comando reaproveitando a conexão persistente; sobe o daemon se preciso. */
export async function daemonExec(urlOrParsed, command, opts = {}) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const sockPath = daemonSocketPath(parsed);
  let sock = await tryConnect(sockPath);
  if (!sock) {
    startDaemon(parsed);
    sock = await waitReady(sockPath, 15000);
    if (!sock) {
      throw new Error("não foi possível iniciar a conexão persistente");
    }
  }
  try {
    return await request(sock, {
      t: "exec",
      command,
      timeoutMs: opts.timeoutMs || 30000,
    });
  } finally {
    sock.destroy();
  }
}

/** Encerra o daemon da sessão. Retorna true se havia um daemon rodando. */
export async function shutdownDaemon(urlOrParsed) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const sock = await tryConnect(daemonSocketPath(parsed), 800);
  if (!sock) return false;
  try {
    sock.write(JSON.stringify({ t: "shutdown" }) + "\n");
  } catch {
    /* ignora */
  }
  sock.destroy();
  return true;
}

/** Encerra todos os daemons locais (apenas Unix). Retorna quantos fechou. */
export async function shutdownAllDaemons() {
  if (IS_WINDOWS) return 0;
  const home = process.env.MOSHI_HOME || path.join(os.homedir(), ".moshi");
  const dir = path.join(home, "run");
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".sock"));
  } catch {
    return 0;
  }
  let count = 0;
  for (const file of files) {
    const sockPath = path.join(dir, file);
    const sock = await tryConnect(sockPath, 500);
    if (!sock) continue;
    try {
      sock.write(JSON.stringify({ t: "shutdown" }) + "\n");
    } catch {
      /* ignora */
    }
    sock.destroy();
    count++;
  }
  return count;
}

/** Loop do daemon (não chame direto; use bin/moshi-daemon.js). */
export async function serve(sockPath, urlString) {
  const parsed = parseSshxUrl(urlString);
  const session = await connectSession(parsed, { name: "moshi", autoReconnect: true });
  session.startPing();

  if (!session.canWrite) {
    process.exit(1);
  }
  const sid = await session.ensureShell({ preferNew: false });

  if (!IS_WINDOWS) {
    fs.mkdirSync(path.dirname(sockPath), { recursive: true });
    try {
      fs.unlinkSync(sockPath);
    } catch {
      /* não existia */
    }
  }

  const exit = () => {
    try {
      server.close();
    } catch {
      /* ignora */
    }
    if (!IS_WINDOWS) {
      try {
        fs.unlinkSync(sockPath);
      } catch {
        /* ignora */
      }
    }
    process.exit(0);
  };

  let idle = setTimeout(exit, IDLE_MS);
  const resetIdle = () => {
    clearTimeout(idle);
    idle = setTimeout(exit, IDLE_MS);
  };

  let chain = Promise.resolve();
  const server = net.createServer((sock) => {
    let buf = "";
    sock.on("error", () => {});
    sock.on("data", (d) => {
      buf += d.toString("utf8");
      let idx;
      while ((idx = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        let req;
        try {
          req = JSON.parse(line);
        } catch {
          continue;
        }
        if (req.t === "ping") {
          sock.write(JSON.stringify({ t: "pong" }) + "\n");
          continue;
        }
        if (req.t === "shutdown") {
          try {
            sock.write(JSON.stringify({ t: "bye" }) + "\n");
          } catch {
            /* ignora */
          }
          setTimeout(exit, 50);
          continue;
        }
        if (req.t === "exec" && typeof req.command === "string" && req.command.trim()) {
          resetIdle();
          chain = chain.then(async () => {
            try {
              const { code, output } = await runCommand(session, sid, req.command, {
                timeoutMs: req.timeoutMs || 30000,
              });
              sock.write(JSON.stringify({ t: "done", code, output }) + "\n");
            } catch (err) {
              try {
                sock.write(JSON.stringify({ t: "err", message: err.message }) + "\n");
              } catch {
                /* cliente foi embora */
              }
            }
          });
        }
      }
    });
  });

  server.on("error", () => process.exit(1));
  server.listen(sockPath);

  session.on("close", exit);
  session.on("error", () => {});
}
