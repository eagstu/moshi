#!/usr/bin/env node
/** Moshi — cliente SSH para sessões SSHX. */
import { parseSshxUrl } from "../lib/url.js";
import { execCommand, listSession } from "../lib/exec.js";
import { attach } from "../lib/attach.js";
import { repl } from "../lib/repl.js";
import { banner, gray, green, red, yellow } from "../lib/style.js";

const HELP_BODY = `Uso:
  moshi <url>                     Anexa um terminal interativo
  moshi <url> --repl              Muitos comandos na mesma conexão
  moshi <url> "<comando>"         Executa um comando e sai
  moshi <url> --script <arq.sh>   Executa um script linha a linha
  moshi <url> --list              Lista terminais e usuários da sessão

Opções:
  --new                  Cria um terminal novo em vez de usar o mais recente
  --repl                 REPL persistente: conecta uma vez, roda vários comandos
  --timeout <ms>         Tempo máximo por comando (padrão: 30000)
  --name <nome>          Nome do usuário na sessão (padrão: moshi)
  --echo                 Mostra a saída bruta enquanto executa
  -h, --help             Mostra esta ajuda

A URL precisa conter a chave: https://sshx.io/s/<id>#<chave>[,<senha>]
Com senha de escrita, o Moshi pode digitar; sem, apenas observa.

Exemplos:
  moshi "https://sshx.io/s/A1b2C3#chave-secreta" "uname -a"
  moshi "https://sshx.io/s/A1b2C3#chave,senha" --repl
  moshi "https://sshx.io/s/A1b2C3#chave,senha" --script deploy.sh
`;

function fail(msg) {
  console.error(red("moshi: " + msg));
  process.exit(2);
}

function parseArgs(argv) {
  const opts = { timeoutMs: 30000, name: "moshi", echo: false, preferNew: false, list: false, script: null, repl: false };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      console.log(banner());
      console.log("");
      console.log(HELP_BODY);
      process.exit(0);
    } else if (a === "--timeout") {
      opts.timeoutMs = parseInt(argv[++i], 10) || opts.timeoutMs;
    } else if (a === "--name") {
      opts.name = argv[++i] || opts.name;
    } else if (a === "--echo") {
      opts.echo = true;
    } else if (a === "--new") {
      opts.preferNew = true;
    } else if (a === "--repl") {
      opts.repl = true;
    } else if (a === "--list") {
      opts.list = true;
    } else if (a === "--script") {
      opts.script = argv[++i] || fail("--script exige um caminho");
    } else {
      rest.push(a);
    }
  }
  return { opts, rest };
}

const { opts, rest } = parseArgs(process.argv.slice(2));
if (!rest.length) {
  console.log(banner());
  console.log("");
  console.log(HELP_BODY);
  process.exit(1);
}

let url;
try {
  url = parseSshxUrl(rest[0]);
} catch (err) {
  fail(err.message);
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
  process.exit(0);
}

if (opts.script) {
  const { readFileSync } = await import("node:fs");
  let script;
  try {
    script = readFileSync(opts.script, "utf8");
  } catch {
    fail(`não foi possível ler o script: ${opts.script}`);
  }
  try {
    const { code, output } = await execCommand(url, script.trim(), opts);
    if (output.trim()) process.stdout.write(output.trimEnd() + "\n");
    process.exit(code);
  } catch (err) {
    fail(err.message);
  }
}

if (rest.length > 1) {
  const command = rest.slice(1).join(" ");
  try {
    const { code, output } = await execCommand(url, command, opts);
    if (output.trim()) process.stdout.write(output.trimEnd() + "\n");
    process.exit(code);
  } catch (err) {
    fail(err.message);
  }
}

if (opts.repl) {
  await repl(url, opts).catch((err) => fail(err.message));
} else {
  attach(url, opts).catch((err) => fail(err.message));
}
