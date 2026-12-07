#!/usr/bin/env node
/** Moshi — cliente SSH para sessões SSHX. */
import { readFileSync } from "node:fs";
import { parseSshxUrl } from "../lib/url.js";
import { execCommand, listSession } from "../lib/exec.js";
import { daemonExec, shutdownDaemon, shutdownAllDaemons } from "../lib/daemon.js";
import { attach } from "../lib/attach.js";
import { checkForUpdate, printUpdateNotice, runUpdate } from "../lib/update.js";
import { banner, gray, green, red, yellow } from "../lib/style.js";

const localVersion = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
).version;

const HELP_BODY = `Uso:
  moshi <url>                     Anexa um terminal interativo
  moshi <url> "<comando>"         Executa um comando e sai
  moshi <url> --script <arq.sh>   Executa um script linha a linha
  moshi <url> --list              Lista terminais e usuários da sessão
  moshi close <url>               Encerra a conexão persistente da sessão
  moshi close                     Encerra todas as conexões persistentes
  moshi update                    Atualiza o Moshi para a última versão

Opções:
  --new                  Cria um terminal novo em vez de usar o mais recente
  --shell <n>            Anexa a um terminal específico (ex.: --shell 1)
  --timeout <ms>         Tempo máximo por comando (padrão: 30000)
  --name <nome>          Nome do usuário na sessão (padrão: moshi)
  --echo                 Mostra a saída bruta enquanto executa
  --no-daemon            Não usar a conexão persistente (conecta e sai)
  -h, --help             Mostra esta ajuda

A conexão é persistente por padrão: o primeiro comando mantém a sessão
aberta em segundo plano e os próximos reutilizam a mesma conexão.
Encerre com 'moshi close' quando não precisar mais.

A URL precisa conter a chave: https://sshx.io/s/<id>#<chave>[,<senha>]
Com senha de escrita, o Moshi pode digitar; sem, apenas observa.

Exemplos:
  moshi "https://sshx.io/s/A1b2C3#chave-secreta" "uname -a"
  moshi "https://sshx.io/s/A1b2C3#chave,senha" "df -h"
  moshi close "https://sshx.io/s/A1b2C3#chave,senha"
`;

// A checagem de atualização roda em TODA invocação, mesmo sem URL.
const updateCheck = checkForUpdate(localVersion);

process.on("SIGINT", () => process.exit(130));

async function fail(msg) {
  console.error(red("moshi: " + msg));
  await printUpdateNotice(updateCheck);
  process.exit(2);
}

async function exitWithNotice(code) {
  await printUpdateNotice(updateCheck);
  process.exit(code);
}

async function parseArgs(argv) {
  const opts = {
    timeoutMs: 30000,
    name: "moshi",
    echo: false,
    preferNew: false,
    sid: null,
    list: false,
    script: null,
    noDaemon: false,
  };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      console.log(banner());
      console.log("");
      console.log(HELP_BODY);
      await exitWithNotice(0);
    } else if (a === "--timeout") {
      opts.timeoutMs = parseInt(argv[++i], 10) || opts.timeoutMs;
    } else if (a === "--name") {
      opts.name = argv[++i] || opts.name;
    } else if (a === "--echo") {
      opts.echo = true;
    } else if (a === "--new") {
      opts.preferNew = true;
    } else if (a === "--shell") {
      opts.sid = parseInt(argv[++i], 10);
      if (!Number.isFinite(opts.sid) || opts.sid < 0) await fail("--shell exige um número de terminal (ex.: --shell 1)");
    } else if (a === "--list") {
      opts.list = true;
    } else if (a === "--script") {
      if (!argv[++i]) await fail("--script exige um caminho");
      opts.script = argv[i];
    } else if (a === "--no-daemon") {
      opts.noDaemon = true;
    } else {
      rest.push(a);
    }
  }
  return { opts, rest };
}

const { opts, rest } = await parseArgs(process.argv.slice(2));

if (rest[0] === "update") {
  process.exit(await runUpdate());
}

if (rest[0] === "close") {
  const target = rest[1];
  if (target) {
    let parsed;
    try {
      parsed = parseSshxUrl(target);
    } catch (err) {
      await fail(err.message);
    }
    const had = await shutdownDaemon(parsed);
    console.log(
      had
        ? green("[moshi] conexão persistente encerrada.")
        : gray("[moshi] nenhuma conexão persistente ativa para essa sessão.")
    );
  } else {
    const count = await shutdownAllDaemons();
    console.log(
      count > 0
        ? green(`[moshi] ${count} conexão(ões) persistente(s) encerrada(s).`)
        : gray("[moshi] nenhuma conexão persistente ativa.")
    );
  }
  await exitWithNotice(0);
}

if (!rest.length) {
  console.log(banner());
  console.log("");
  console.log(HELP_BODY);
  await exitWithNotice(1);
}

let url;
try {
  url = parseSshxUrl(rest[0]);
} catch (err) {
  await fail(err.message);
}

process.on("unhandledRejection", (err) => {
  console.error(red("moshi: " + (err && err.message)));
  process.exit(1);
});

if (opts.list) {
  const info = await listSession(url, { name: opts.name });
  console.log(`${gray("sessão:")} ${info.sessionName}`);
  console.log(`${gray("escrita:")} ${info.canWrite ? green("sim") : yellow("não (somente leitura)")}`);
  console.log(
    `${gray("terminais:")} ${info.shells.map(([id, w]) => `#${id} (${w.cols}x${w.rows})`).join(", ") || "nenhum"}`
  );
  console.log(`${gray("usuários:")} ${info.users.map(([, u]) => u.name || "?").join(", ") || "nenhum"}`);
  await exitWithNotice(0);
}

function runOne(command) {
  if (opts.noDaemon || process.env.MOSHI_NO_DAEMON) {
    return execCommand(url, command, opts);
  }
  return daemonExec(url, command, opts).catch(() => execCommand(url, command, opts));
}

if (opts.script) {
  let script;
  try {
    script = readFileSync(opts.script, "utf8");
  } catch {
    await fail(`não foi possível ler o script: ${opts.script}`);
  }
  try {
    const { code, output } = await runOne(script.trim());
    if (output.trim()) process.stdout.write(output.trimEnd() + "\n");
    await exitWithNotice(code);
  } catch (err) {
    await fail(err.message);
  }
}

if (rest.length > 1) {
  const command = rest.slice(1).join(" ");
  try {
    const { code, output } = await runOne(command);
    if (output.trim()) process.stdout.write(output.trimEnd() + "\n");
    await exitWithNotice(code);
  } catch (err) {
    await fail(err.message);
  }
}

attach(url, opts).catch((err) => fail(err.message));
printUpdateNotice(updateCheck);
