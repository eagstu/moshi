/**
 * Cliente de sessão SSHX para viewers: WebSocket + CBOR, no mesmo formato do
 * frontend web do SSHX (src/lib/srocket.ts + Session.svelte).
 */
import { EventEmitter } from "node:events";
import WebSocket from "ws";
import { encode, decode } from "cbor-x";
import crypto from "node:crypto";

import { deriveKey, zeros, encryptSegment, decryptSegment, STREAM_OUTPUT, STREAM_INPUT } from "./crypto.js";

/** Números aleatórios grandes são enviados como Number (o SSHX aceita u64). */
function randomOffset() {
  const max = 2 ** 45;
  return BigInt(Math.floor(Math.random() * max));
}

export class SshxSession extends EventEmitter {
  constructor(parsed, { name = "moshi", log = () => {} } = {}) {
    super();
    this.parsed = parsed;
    this.name = name;
    this.log = log;
    this.ws = null;
    this.userId = null;
    this.userName = null;
    this.canWrite = false;
    this.users = new Map();
    this.shells = new Map(); // sid -> { x, y, rows, cols }
    this.counter = randomOffset(); // contador de offsets do input
    this.closed = false;
    this.invalidAuth = false;
    this.connectPromise = null;
    // Evita que emit('error') sem listener derrube o processo.
    this.on("error", () => {});
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(encode(obj));
      return true;
    }
    return false;
  }

  async connect({ timeoutMs = 15000 } = {}) {
    if (this.connectPromise) return this.connectPromise;
    this.connectPromise = this.#connect(timeoutMs);
    return this.connectPromise;
  }

  async #connect(timeoutMs) {
    const { wsUrl, key, writePassword } = this.parsed;
    this.encKey = await deriveKey(key);
    this.writeKey = writePassword ? await deriveKey(writePassword) : null;

    const authZeros = await zeros(this.encKey);
    const writeZeros = this.writeKey ? await zeros(this.writeKey) : null;

    this.ws = new WebSocket(wsUrl, { maxPayload: 64 * 1024 * 1024 });
    this.ws.binaryType = "arraybuffer";

    const timer = setTimeout(() => {
      this.ws.terminate();
      this.emit("error", new Error(`tempo esgotado ao conectar em ${wsUrl}`));
    }, timeoutMs);

    // Os handlers precisam ser anexados antes de esperar o "open": o servidor
    // pode mandar o hello no mesmo segmento TCP do fim do handshake.
    const helloPromise = this.waitFor("hello", timeoutMs);
    this.ws.on("message", (buf) => this.#onMessage(new Uint8Array(buf)));
    this.ws.on("close", (code, reason) => {
      clearTimeout(timer);
      this.closed = true;
      const why = reason ? reason.toString() : "";
      this.emit("close", { code, why });
    });
    this.ws.on("error", (err) => this.emit("error", err));

    await new Promise((resolve, reject) => {
      this.ws.once("open", resolve);
      this.ws.once("error", reject);
    });

    this.send({ authenticate: [authZeros, writeZeros] });

    await helloPromise;
    clearTimeout(timer);
    // O invalidAuth pode chegar logo depois do hello; dá um tempo curto para ele.
    if (!this.invalidAuth) {
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 250);
        this.once("invalid-auth", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    if (this.invalidAuth) {
      this.closed = true;
      throw new Error("chave de criptografia inválida para esta sessão");
    }
    this.send({ setName: this.name });
    await this.refreshUsers(3000).catch(() => {});
    return this;
  }

  #onMessage(bytes) {
    let msg;
    try {
      msg = decode(bytes);
    } catch (err) {
      this.emit("error", new Error(`mensagem CBOR inválida: ${err.message}`));
      return;
    }
    if (msg == null) return;

    if (msg.hello) {
      const [uid, name] = msg.hello;
      this.userId = Number(uid);
      this.userName = name;
      this.log(`conectado como usuário #${uid} em "${name}"`);
      this.emit("hello", { uid: this.userId, name });
    } else if ("invalidAuth" in msg) {
      this.invalidAuth = true;
      this.emit("invalid-auth");
      this.emit("error", new Error("chave de criptografia inválida para esta sessão"));
    } else if (msg.users) {
      this.users = new Map(msg.users.map(([uid, user]) => [Number(uid), user]));
      const me = this.users.get(this.userId);
      if (me) this.canWrite = Boolean(me.canWrite);
      this.emit("users", this.users);
    } else if (msg.userDiff) {
      const [uid, user] = msg.userDiff;
      if (user) {
        this.users.set(Number(uid), user);
        if (Number(uid) === this.userId) this.canWrite = Boolean(user.canWrite);
      } else {
        this.users.delete(Number(uid));
      }
      this.emit("users", this.users);
    } else if (msg.shells) {
      const next = new Map(
        msg.shells.map(([sid, winsize]) => [
          Number(sid),
          { x: winsize.x, y: winsize.y, rows: winsize.rows, cols: winsize.cols },
        ])
      );
      const added = [...next.keys()].filter((sid) => !this.shells.has(sid));
      const removed = [...this.shells.keys()].filter((sid) => !next.has(sid));
      this.shells = next;
      this.emit("shells", next, { added, removed });
    } else if (msg.chunks) {
      const [sid, seqnum, chunks] = msg.chunks;
      let offset = BigInt(seqnum);
      const stream = STREAM_OUTPUT | BigInt(Number(sid));
      for (const chunk of chunks) {
        const data = decryptSegment(this.encKey, stream, offset, Buffer.from(chunk));
        offset += BigInt(chunk.length);
        this.emit("data", Number(sid), data);
      }
    } else if (msg.hear) {
      const [uid, name, text] = msg.hear;
      this.emit("chat", { uid: Number(uid), name, text });
    } else if ("shellLatency" in msg) {
      this.emit("shell-latency", Number(msg.shellLatency));
    } else if ("pong" in msg) {
      this.emit("pong", Number(msg.pong));
    } else if (msg.error) {
      this.emit("error", new Error(`servidor: ${msg.error}`));
    }
  }

  /** Espera um evento com predicado opcional. */
  waitFor(event, timeoutMs = 10000, predicate = null) {
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(new Error("sessão fechada"));
      const onEvent = (value) => {
        if (!predicate || predicate(value)) {
          cleanup();
          resolve(value);
        }
      };
      const onError = (err) => {
        cleanup();
        reject(err);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`tempo esgotado esperando "${event}"`));
      }, timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        this.off(event, onEvent);
        this.off("error", onError);
      };
      this.on(event, onEvent);
      this.on("error", onError);
    });
  }

  async refreshUsers(timeoutMs = 3000) {
    const initial = JSON.stringify([...this.users.entries()]);
    for (let i = 0; i < 10; i++) {
      if (this.users.has(this.userId)) return this.users;
      await new Promise((r) => setTimeout(r, timeoutMs / 10));
      if (JSON.stringify([...this.users.entries()]) !== initial) continue;
    }
    return this.users;
  }

  /** Retorna o shell mais recente; cria um novo se não existir nenhum. */
  async ensureShell({ createIfMissing = true, preferNew = false } = {}) {
    const shells = await this.waitFor("shells", 10000, (s) => s.size > 0 || !createIfMissing).catch(() => this.shells);
    let sid;
    if (preferNew || shells.size === 0) {
      if (!this.canWrite) {
        throw new Error("sessão em modo somente leitura — não é possível criar terminal nem digitar");
      }
      if (preferNew || shells.size === 0) {
        this.send({ create: [0, 0] });
        const updated = await this.waitFor("shells", 10000, (s) => s.size > (preferNew ? shells.size : 0));
        sid = Math.max(...updated.keys());
      }
    } else {
      sid = Math.max(...shells.keys());
    }
    this.subscribe(sid);
    return sid;
  }

  subscribe(sid, chunknum = 0) {
    this.send({ subscribe: [sid, chunknum] });
  }

  /** Escreve bytes brutos no terminal (como se fossem digitados). */
  write(sid, data) {
    if (!this.canWrite) {
      throw new Error("sem permissão de escrita nesta sessão (URL sem senha de escrita)");
    }
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const offset = this.counter;
    this.counter += BigInt(buf.length);
    const encrypted = encryptSegment(this.encKey, STREAM_INPUT, offset, buf);
    this.send({ data: [sid, encrypted, offset] });
  }

  resize(sid, rows, cols) {
    const ws = this.shells.get(sid) || { x: 0, y: 0, rows: 24, cols: 80 };
    this.send({
      move: [
        sid,
        { x: ws.x, y: ws.y, rows: Math.max(2, rows), cols: Math.max(8, cols) },
      ],
    });
  }

  close() {
    this.closed = true;
    try {
      this.ws?.close();
    } catch {
      /* ignora */
    }
  }

  /** Ping periódico para manter a conexão viva. */
  startPing(intervalMs = 20000) {
    this.pingTimer = setInterval(() => this.send({ ping: Date.now() }), intervalMs);
  }

  stopPing() {
    clearInterval(this.pingTimer);
  }
}

export async function connectSession(parsed, opts) {
  const session = new SshxSession(parsed, opts);
  await session.connect(opts);
  return session;
}
