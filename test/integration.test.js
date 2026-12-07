import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { MockSshx } from "./mock-server.js";
import { execCommand, listSession, runCommand } from "../lib/exec.js";
import { SshxSession, connectSession } from "../lib/session.js";
import { daemonExec, shutdownDaemon } from "../lib/daemon.js";
import { parseSshxUrl } from "../lib/url.js";

const run = promisify(execFile);
const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "moshi.js");

let mock;

before(async () => {
  mock = await new MockSshx({ key: "integration-key" }).start();
});

after(async () => {
  await mock.close();
});

test("execCommand roda um comando de ponta a ponta", async () => {
  const { code, output } = await execCommand(mock.url, "echo hello world", { timeoutMs: 10000 });
  assert.equal(code, 0);
  assert.match(output, /hello world/);
});

test("execCommand devolve o código de saída do comando", async () => {
  const { code } = await execCommand(mock.url, "fail", { timeoutMs: 10000 });
  assert.equal(code, 3);
});

test("execCommand roda pwd", async () => {
  const { output } = await execCommand(mock.url, "pwd", { timeoutMs: 10000 });
  assert.match(output, /\/home\/mock/);
});

test("CLI bin/moshi.js executa comando e sai com o código correto", async () => {
  const env = { ...process.env, MOSHI_NO_DAEMON: "1" };
  const { stdout } = await run(process.execPath, [BIN, mock.url, "echo cli-test", "--timeout", "10000"], { env });
  assert.match(stdout, /cli-test/);

  await assert.rejects(
    run(process.execPath, [BIN, mock.url, "fail", "--timeout", "10000"], { env }),
    (err) => err.code === 3
  );
});

test("CLI --list mostra a sessão", async () => {
  const { stdout } = await run(
    process.execPath,
    [BIN, mock.url, "--list", "--timeout", "10000"],
    { env: { ...process.env, MOSHI_NO_DAEMON: "1" } }
  );
  assert.match(stdout, /moshi-mock/);
  assert.match(stdout, /terminais: #1/);
});

test("chave errada é rejeitada com invalidAuth", async () => {
  const badUrl = mock.url.replace("integration-key", "chave-errada");
  const session = new SshxSession(parseSshxUrl(badUrl));
  await assert.rejects(
    session.connect({ timeoutMs: 8000 }),
    /chave de criptografia inválida/
  );
  session.close();
});

test("listSession retorna shells e usuários", async () => {
  const info = await listSession(mock.url, { timeoutMs: 8000 });
  assert.equal(info.sessionName, "moshi-mock");
  assert.ok(info.shells.length >= 1);
  assert.ok(info.users.length >= 1);
});

test("estabilizador: reconecta sozinho após queda e continua servindo comandos", async () => {
  const before = mock.connections;
  const session = await connectSession(parseSshxUrl(mock.url), { autoReconnect: true });
  const sid = await session.ensureShell({});
  const reconnected = new Promise((resolve) => session.once("reconnected", resolve));
  mock.dropClients();
  await reconnected;
  assert.ok(mock.connections > before, "deve abrir uma nova conexão");
  const { code, output } = await runCommand(session, sid, "echo depois-da-queda", { timeoutMs: 10000 });
  assert.equal(code, 0);
  assert.match(output, /depois-da-queda/);
  session.close();
});

test("ensureShell não cria terminal esporão quando já existe um", async () => {
  const session = await connectSession(parseSshxUrl(mock.url), { autoReconnect: false });
  const before = new Set(session.shells.keys());
  const sid = await session.ensureShell({});
  assert.ok(before.has(sid), "deve usar um terminal que já existia");
  assert.equal(session.shells.size, before.size, "não deve criar terminal novo");
  session.close();
});

test("moshi close encerra o daemon da conexão persistente", async () => {
  const parsed = parseSshxUrl(mock.url);
  await daemonExec(parsed, "echo setup-close", { timeoutMs: 10000 });
  assert.equal(await shutdownDaemon(parsed), true, "deve encerrar o daemon ativo");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await shutdownDaemon(parsed), false, "daemon deve ter saído");
  const { output } = await daemonExec(parsed, "echo depois-do-close", { timeoutMs: 15000 });
  assert.match(output, /depois-do-close/, "deve subir um daemon novo transparentemente");
  await shutdownDaemon(parsed);
});

test("conexão persistente: dois comandos do CLI usam a mesma conexão", async () => {
  const connectionsBefore = mock.connections;
  const first = await run(process.execPath, [BIN, mock.url, "echo um", "--timeout", "10000"]);
  assert.match(first.stdout, /um/);
  const second = await run(process.execPath, [BIN, mock.url, "echo dois", "--timeout", "10000"]);
  assert.match(second.stdout, /dois/);
  assert.equal(mock.connections, connectionsBefore + 1, "deve reutilizar a mesma conexão via daemon");
  const direct = await run(
    process.execPath,
    [BIN, mock.url, "echo tres", "--timeout", "10000"],
    { env: { ...process.env, MOSHI_NO_DAEMON: "1" } }
  );
  assert.match(direct.stdout, /tres/);
  assert.equal(mock.connections, connectionsBefore + 2, "--no-daemon conecta direto");
});
