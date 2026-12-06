/**
 * Execução one-shot de comandos em uma sessão SSHX.
 *
 * O comando é envelopado em uma subshell e seguido de um marcador
 * `__MOSHI_DONE_<code>__`. O eco do SSHX mostra o comando com as aspas
 * (`__"MOSHI"_DONE_"$?"__`), então o marcador decifrado só aparece na
 * saída real do shell — o que permite detectar o fim e o código de saída.
 */
import { parseSshxUrl } from "./url.js";
import { connectSession } from "./session.js";

const MARKER_RE = /__MOSHI_DONE_(\d+)__/;

export function wrapCommand(command) {
  return `( ${command}\n)\necho __"MOSHI"_DONE_"$?"__\n`;
}

export async function execCommand(urlOrParsed, command, opts = {}) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const { timeoutMs = 30000, echo = false, preferNew = false, onOutput = null } = opts;

  const session = await connectSession(parsed, { name: opts.name || "moshi" });
  try {
    if (!session.canWrite) {
      throw new Error(
        "sessão somente leitura — é necessário a URL completa com senha de escrita (#chave,senha)"
      );
    }

    const sid = await session.ensureShell({ preferNew });
    let text = "";
    let doneCode = null;

    const onData = (id, data) => {
      if (Number(id) !== Number(sid)) return;
      const chunk = data.toString("utf8");
      text += chunk;
      if (echo) process.stdout.write(chunk);
      if (onOutput) onOutput(chunk);
      const match = text.match(MARKER_RE);
      if (match) doneCode = parseInt(match[1], 10);
    };
    session.on("data", onData);

    session.write(sid, Buffer.from(wrapCommand(command), "utf8"));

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
      await new Promise((r) => setTimeout(r, 100));
    }

    const output = text.replace(MARKER_RE, "").replace(wrapCommand(command), "");
    return { code: doneCode, output, sessionId: sid };
  } finally {
    session.close();
  }
}

/** Lista shells e usuários da sessão. */
export async function listSession(urlOrParsed, opts = {}) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const session = await connectSession(parsed, { name: opts.name || "moshi" });
  try {
    await session.waitFor("shells", 8000, () => true).catch(() => {});
    await new Promise((r) => setTimeout(r, 500));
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
