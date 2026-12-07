/**
 * Cliente de sessão SSHX para viewers: WebSocket + CBOR, no mesmo formato do
 * frontend web do SSHX (src/lib/srocket.ts + Session.svelte).
 *
 * Estabilizador: keepalive duplo (ping de aplicação + ping de protocolo com
 * watchdog de pong) e reconexão automática com backoff exponencial quando
 * habilitada (`autoReconnect`), ressincronizando as shells subscritas.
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

const WS_PING_MS = 15_000; // ping de protocolo (mantém NATs/proxies vivos)
const PONG_DEAD_MS = 45_000; // sem pong nem tráfego por tanto tempo = ligação morta
const RECONNECT_MAX_DELAY_MS = 30_000;
const INPUT_QUEUE_MAX = 64 * 1024; // limite do buffer de teclas enquanto offline

export class SshxSession extends EventEmitter {
  constructor(
    parsed,
    { name = "moshi", log = () => {}, autoReconnect = false, fullResync = false, queueInput = false } = {}
  ) {
    super();
    this.parsed = parsed;
    this.name = name;
    this.log = log;
    this.autoReconnect = autoReconnect;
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
    this.subscribed = new Set(); // sids para ressincronizar após reconectar
    this.lastChunk = new Map(); // sid -> último offset recebido (retomada sem duplicar)
    this.fullResync = fullResync; // reconectar rebaixando do offset 0 (attach: reconstrói a tela)
    this.queueInput = queueInput; // segurar teclas enquanto offline (attach) em vez de descartar
    this.inputQueue = [];
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.keepaliveTimer = null;
    this.lastPong = Date.now();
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
    this.connectPromise = this.#handshake(timeoutMs);
    try {
      return await this.connectPromise;
    } finally {
      this.connectPromise = null;
    }
  }

  /** Handshake completo: deriva chaves, abre o socket e autentica. */
  async #handshake(timeoutMs) {
    const { key, writePassword } = this.parsed;
    this.encKey = await deriveKey(key);
    this.writeKey = writePassword ? await deriveKey(writePassword) : null;

    await this.#openSocket(timeoutMs);

    this.send({ setName: this.name });
    await this.refreshUsers(3000).catch(() => {});
    return this;
  }

  /** Abre o WebSocket, autentica e espera o hello. */
  async #openSocket(timeoutMs) {
    const { wsUrl, key, writePassword } = this.parsed;
    if (!this.encKey) {
      this.encKey = await deriveKey(key);
      this.writeKey = writePassword ? await deriveKey(writePassword) : null;
    }

    const authZeros = await zeros(this.encKey);
    const writeZeros = this.writeKey ? await zeros(this.writeKey) : null;

    const ws = new WebSocket(wsUrl, { maxPayload: 64 * 1024 * 1024 });
    this.ws = ws;
    ws.binaryType = "arraybuffer";
    this.lastPong = Date.now();

    const timer = setTimeout(() => {
      ws.terminate();
      this.emit("error", new Error(`tempo esgotado ao conectar em ${wsUrl}`));
    }, timeoutMs);

    // Os handlers precisam ser anexados antes de esperar o "open": o servidor
    // pode mandar o hello no mesmo segmento TCP do fim do handshake.
    const helloPromise = this.waitFor("hello", timeoutMs);
    ws.on("message", (buf) => {
      this.lastPong = Date.now();
      this.#onMessage(new Uint8Array(buf));
    });
    ws.on("pong", () => {
      this.lastPong = Date.now();
    });
    ws.on("close", (code, reason) => this.#onSocketClose(code, reason));
    ws.on("error", (err) => this.emit("error", err));

    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });

    this.send({ authenticate: [authZeros, writeZeros] });

    await helloPromise;
    clearTimeout(timer);
    this.#startKeepalive();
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
  }

  /** Keepalive: ping de protocolo + watchdog que mata sockets mortos. */
  #startKeepalive() {
    this.#stopKeepalive();
    this.keepaliveTimer = setInterval(() => {
      if (this.closed) return;
      if (this.ws && Date.now() - this.lastPong > PONG_DEAD_MS) {
        this.ws.terminate(); // dispara close → reconexão
        return;
      }
      try {
        this.ws?.ping();
      } catch {
        /* socket fechando */
      }
    }, WS_PING_MS);
  }

  #stopKeepalive() {
    clearInterval(this.keepaliveTimer);
  }

  #onSocketClose(code, reason) {
    this.#stopKeepalive();
    this.ws = null;
    if (this.closed) return;
    if (!this.autoReconnect || code === 4404) {
      this.closed = true;
      const why = reason ? reason.toString() : "";
      this.emit("close", { code, why });
      return;
    }
    this.#scheduleReconnect();
  }

  #scheduleReconnect() {
    if (this.reconnectTimer || this.closed) return;
    const attempt = ++this.reconnectAttempts;
    const delay = Math.min(RECONNECT_MAX_DELAY_MS, 1000 * 2 ** (attempt - 1)) + Math.random() * 500;
    this.emit("reconnecting", { attempt, delayMs: Math.round(delay) });
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      await this.#reconnect(attempt);
    }, delay);
    this.reconnectTimer.unref?.();
  }

  async #reconnect(attempt) {
    if (this.closed) return;
    try {
      await this.#openSocket(15000);
      for (const sid of this.subscribed) {
        this.subscribe(sid, this.fullResync ? 0 : (this.lastChunk.get(sid) ?? 0));
      }
      this.send({ setName: this.name });
      this.#flushInput();
      this.reconnectAttempts = 0;
      this.emit("reconnected", { attempt });
    } catch {
      this.#scheduleReconnect();
    }
  }

  #flushInput() {
    const queue = this.inputQueue;
    this.inputQueue = [];
    for (const [sid, buf] of queue) {
      try {
        this.#sendInput(sid, buf);
      } catch {
        /* sessão fechando */
      }
    }
    if (queue.length > 0) this.emit("input-flushed", queue.length);
  }

  /** Espera a conexão voltar (útil após queda com autoReconnect). */
  async waitOnline(timeoutMs = 15000) {
    const start = Date.now();
    while ((!this.ws || this.ws.readyState !== WebSocket.OPEN) && !this.closed) {
      if (Date.now() - start > timeoutMs) {
        throw new Error("conexão indisponível (sessão não reconectou)");
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    if (this.closed) throw new Error("sessão fechada");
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
      this.lastChunk.set(Number(sid), Number(offset));
    } else if (msg.hear) {
      const [uid, name, text] = msg.hear;
      this.emit("chat", { uid: Number(uid), name, text });
    } else if ("shellLatency" in msg) {
      this.emit("shell-latency", Number(msg.shellLatency));
    } else if ("pong" in msg) {
      this.lastPong = Date.now();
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

  /** Retorna o shell mais recente; cria um novo apenas se não existir nenhum. */
  async ensureShell({ createIfMissing = true, preferNew = false } = {}) {
    if (!preferNew && this.shells.size > 0) {
      const existing = Math.max(...this.shells.keys());
      this.subscribe(existing);
      return existing;
    }
    if (!preferNew && !createIfMissing) {
      throw new Error("nenhum terminal aberto nesta sessão");
    }
    if (!this.canWrite) {
      throw new Error("sessão em modo somente leitura — não é possível criar terminal nem digitar");
    }
    const before = new Set(this.shells.keys());
    this.send({ create: [0, 0] });
    const updated = await this.waitFor("shells", 10000, (s) => [...s.keys()].some((k) => !before.has(k)));
    const sid = Math.max(...updated.keys());
    this.subscribe(sid);
    return sid;
  }

  subscribe(sid, chunknum = 0) {
    this.subscribed.add(Number(sid));
    this.send({ subscribe: [sid, chunknum] });
  }

  /** Escreve bytes brutos no terminal (como se fossem digitados). */
  write(sid, data) {
    if (!this.canWrite) {
      throw new Error("sem permissão de escrita nesta sessão (URL sem senha de escrita)");
    }
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.queueInput) {
        const queued = this.inputQueue.reduce((n, [, b]) => n + b.length, 0);
        if (queued + buf.length > INPUT_QUEUE_MAX) {
          throw new Error("buffer de entrada cheio — conexão offline há tempo demais");
        }
        this.inputQueue.push([sid, buf]);
        return;
      }
      throw new Error("desconectado — aguardando reconexão");
    }
    this.#sendInput(sid, buf);
  }

  #sendInput(sid, buf) {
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
    this.#stopKeepalive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      this.ws?.close();
    } catch {
      /* ignora */
    }
  }

  /** Deprecado: o keepalive de protocolo já roda desde o connect (compatibilidade). */
  startPing() {}

  stopPing() {}
}

export async function connectSession(parsed, opts) {
  const session = new SshxSession(parsed, opts);
  await session.connect(opts);
  return session;
}
