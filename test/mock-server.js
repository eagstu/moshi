/**
 * Servidor SSHX simulado (apenas loopback) para testes de integração.
 * Implementa o mesmo protocolo do visualizador do SSHX: CBOR + AES-CTR.
 */
import { WebSocketServer } from "ws";
import { encode, decode } from "cbor-x";

import { deriveKey, zeros, decryptSegment, encryptSegment, STREAM_OUTPUT, STREAM_INPUT } from "../lib/crypto.js";

const PROMPT = "moshi@mock:~$ ";

export class MockSshx {
  constructor({ key = "test-key-123", writePassword = null } = {}) {
    this.key = key;
    this.writePassword = writePassword;
    this.wss = null;
    this.port = null;
    this.nextSid = 1;
  }

  async start() {
    this.encKey = await deriveKey(this.key);
    this.authZeros = await zeros(this.encKey);
    this.writeZeros = this.writePassword ? await zeros(await deriveKey(this.writePassword)) : null;

    this.wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    await new Promise((resolve) => this.wss.once("listening", resolve));
    this.port = this.wss.address().port;
    this.connections = 0;
    this.wss.on("connection", (ws) => this.#onConnection(ws));

    this.url = `ws://127.0.0.1:${this.port}/s/mocksession#${this.key}${this.writePassword ? "," + this.writePassword : ""}`;
    return this;
  }

  #send(ws, obj) {
    ws.send(encode(obj));
  }

  #shellData(ws, sid, text, offset = 0n) {
    const data = encryptSegment(this.encKey, STREAM_OUTPUT | BigInt(sid), BigInt(offset), Buffer.from(text, "utf8"));
    this.#send(ws, { chunks: [sid, Number(offset), [data]] });
  }

  #onConnection(ws) {
    this.connections++;
    this.#send(ws, { hello: [7, "moshi-mock"] });
    this.#send(ws, {
      users: [[7, { name: "host", cursor: null, focus: null, canWrite: true }]],
    });

    let authenticated = false;
    let writeAccess = true;
    let lastExit = 0;
    let nextSid = 1;
    let groupBuffer = null; // linhas acumuladas dentro de um ( ... )
    const lineBuffers = new Map();

    const shellData = (sid, text) => this.#shellData(ws, sid, text);

    const fakeShell = (cmd) => {
      let out = "";
      if (cmd.startsWith("echo ")) out = cmd.slice(5);
      else if (cmd === "pwd") out = "/home/mock";
      else if (cmd === "false" || cmd === "fail") lastExit = 3;
      else if (cmd) out = `moshi-mock: comando desconhecido: ${cmd}`;
      return out;
    };

    const runLine = (sid, line) => {
      const trimmed = line.trim();
      if (groupBuffer !== null) {
        if (trimmed === ")") {
          const cmd = groupBuffer.trim();
          groupBuffer = null;
          const out = fakeShell(cmd);
          shellData(sid, (out ? out + "\n" : "") + PROMPT);
        } else {
          groupBuffer += "\n" + line;
        }
        return;
      }
      if (!trimmed) {
        shellData(sid, PROMPT);
        return;
      }
      if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
        const out = fakeShell(trimmed.slice(1, -1).trim());
        shellData(sid, (out ? out + "\n" : "") + PROMPT);
        return;
      }
      if (trimmed.startsWith("(")) {
        groupBuffer = trimmed.slice(1);
        return;
      }
      const marker = trimmed.match(/^echo\s+__MOSHI_([A-Za-z0-9]+)_DONE_"?\$\?"?__$/);
      if (marker) {
        shellData(sid, `__MOSHI_${marker[1]}_DONE_${lastExit}__\n` + PROMPT);
        lastExit = 0;
        return;
      }
      shellData(sid, PROMPT);
    };

    ws.on("message", (buf) => {
      let msg;
      try {
        msg = decode(new Uint8Array(buf));
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;

      if (msg.authenticate) {
        const [z, wz] = msg.authenticate;
        if (!Buffer.from(z).equals(this.authZeros)) {
          this.#send(ws, { invalidAuth: null });
          return;
        }
        if (this.writeZeros) {
          writeAccess = Boolean(wz && Buffer.from(wz).equals(this.writeZeros));
        }
        authenticated = true;
        const sid = nextSid++;
        this.#send(ws, { shells: [[sid, { x: 0, y: 0, rows: 24, cols: 80 }]] });
        return;
      }
      if (!authenticated) return;

      if (msg.subscribe) {
        const [sid] = msg.subscribe;
        shellData(sid, PROMPT);
      } else if (msg.create) {
        const sid = nextSid++;
        this.#send(ws, { shells: [[sid, { x: msg.create[0], y: msg.create[1], rows: 24, cols: 80 }]] });
      } else if (msg.move) {
        const [sid, winsize] = msg.move;
        if (winsize) {
          this.#send(ws, { shells: [[sid, { x: winsize.x, y: winsize.y, rows: winsize.rows, cols: winsize.cols }]] });
        }
      } else if (msg.data) {
        if (!writeAccess) {
          this.#send(ws, { error: "somente leitura" });
          return;
        }
        const [sid, encrypted, offset] = msg.data;
        const plain = decryptSegment(this.encKey, STREAM_INPUT, BigInt(offset), Buffer.from(encrypted));
        let acc = (lineBuffers.get(sid) || "") + plain.toString("utf8");
        let idx;
        while ((idx = acc.indexOf("\n")) !== -1) {
          runLine(sid, acc.slice(0, idx));
          acc = acc.slice(idx + 1);
        }
        lineBuffers.set(sid, acc);
      } else if (msg.ping !== undefined) {
        this.#send(ws, { pong: msg.ping });
      }
    });
  }

  /** Derruba todos os clientes conectados (simula queda de rede). */
  dropClients() {
    for (const client of this.wss.clients) client.terminate();
  }

  async close() {
    for (const client of this.wss.clients) client.terminate();
    await new Promise((resolve) => this.wss.close(resolve));
  }
}
