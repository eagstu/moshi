/**
 * Execução de comandos em uma sessão SSHX.
 *
 * O comando é envelopado em uma subshell e seguido de um marcador
 * `__MOSHI_<nonce>_DONE_<code>__` ecoado pelo shell. O nonce é único por
 * execução, então um marcador antigo que ainda esteja na tela (backlog)
 * nunca é confundido com o resultado do comando atual. O eco do SSHX mostra
 * a linha digitada com as aspas (`__MOSHI_x_DONE_"$?"__`), que nunca casa com
 * o marcador decifrado — só a saída real do shell casa.
 */
import { parseSshxUrl } from "./url.js";
import { connectSession } from "./session.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function wrapCommand(command, nonce) {
  return `( ${command}\n)\necho __MOSHI_${nonce}_DONE_"$?"__\n`;
}

function newNonce() {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Roda um comando em uma sessão já conectada e NÃO fecha a sessão.
 * Retorna { code, output }.
 */
export async function runCommand(session, sid, command, opts = {}) {
  const { timeoutMs = 30000, echo = false, onOutput = null } = opts;
  const nonce = newNonce();
  const markerRe = new RegExp(`__MOSHI_${nonce}_DONE_(\\d+)__`);
  const echoRe = new RegExp(`[^\\n]*echo\\s+__MOSHI_${nonce}_DONE_"\\$\\?"__[^\\n]*\\n`, "g");

  let text = "";
  let doneCode = null;

  const onData = (id, data) => {
    if (Number(id) !== Number(sid)) return;
    const chunk = data.toString("utf8");
    text += chunk;
    if (echo) process.stdout.write(chunk);
    if (onOutput) onOutput(chunk);
    if (doneCode === null) {
      const match = text.match(markerRe);
      if (match) doneCode = parseInt(match[1], 10);
    }
  };
  session.on("data", onData);

  try {
    await session.waitOnline?.(timeoutMs);
    session.write(sid, Buffer.from(wrapCommand(command, nonce), "utf8"));

    const start = Date.now();
    while (doneCode === null) {
      if (Date.now() - start > timeoutMs) {
        throw new Error(
          `tempo esgotado (${timeoutMs} ms) esperando o comando terminar.\n` +
            "Última saída recebida:\n" +
            text.slice(-800)
        );
      }
      if (session.closed) {
        throw new Error("a sessão fechou antes de o comando terminar.\n" + text.slice(-800));
      }
      await sleep(100);
    }

    let output = text;
    const echoes = [...output.matchAll(echoRe)];
    if (echoes.length > 0) {
      const last = echoes[echoes.length - 1];
      output = output.slice(last.index + last[0].length);
    }
    output = output.replace(markerRe, "").replace(wrapCommand(command, nonce), "");
    return { code: doneCode, output };
  } finally {
    session.off("data", onData);
  }
}

/** Execução one-shot: conecta, roda o comando e fecha a conexão. */
export async function execCommand(urlOrParsed, command, opts = {}) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const session = await connectSession(parsed, { name: opts.name || "moshi", autoReconnect: true });
  try {
    if (!session.canWrite) {
      throw new Error(
        "sessão somente leitura — é necessário a URL completa com senha de escrita (#chave,senha)"
      );
    }
    const sid = await session.ensureShell({ preferNew: opts.preferNew });
    const { code, output } = await runCommand(session, sid, command, opts);
    return { code, output, sessionId: sid };
  } finally {
    session.close();
  }
}

/** Lista usuários e shells da sessão sem escrever nada. */
export async function listSession(urlOrParsed, opts = {}) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const session = await connectSession(parsed, { name: opts.name || "moshi" });
  try {
    return {
      sessionName: session.userName,
      canWrite: session.canWrite,
      shells: [...session.shells.entries()],
      users: [...session.users.entries()],
    };
  } finally {
    session.close();
  }
}
