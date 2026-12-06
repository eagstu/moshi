/**
 * Modo REPL: uma única conexão SSHX para muitos comandos.
 *
 * Em vez de reconectar a cada comando (modo exec), o REPL mantém a sessão
 * aberta: você digita um comando por linha, vê a saída e o código de saída,
 * e continua. Encerra com `sair`, Ctrl+D; Ctrl+C envia SIGINT ao terminal
 * remoto, como em um SSH de verdade.
 */
import readline from "node:readline";
import { parseSshxUrl } from "./url.js";
import { connectSession } from "./session.js";
import { runCommand } from "./exec.js";
import { banner, tag, gray, green, red } from "./style.js";

const EXIT_WORDS = new Set(["sair", "exit", "quit", "q"]);

export async function repl(urlOrParsed, opts = {}) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const stdout = process.stdout;

  const session = await connectSession(parsed, { name: opts.name || "moshi" });
  session.startPing();

  const shutdown = (code, message = null) => {
    rl.close();
    session.stopPing();
    session.close();
    if (message) stdout.write("\n" + message + "\n");
    process.exit(code);
  };

  if (!session.canWrite) {
    session.close();
    throw new Error(
      "sessão somente leitura — o REPL precisa da URL completa com senha de escrita (#chave,senha)"
    );
  }

  const sid = await session.ensureShell({ preferNew: opts.preferNew });

  stdout.write(banner() + "\n");
  stdout.write(
    `${tag()} conectado ao terminal ${green("#" + sid)}` +
      gray(" — todos os comandos rodam na mesma conexão.") + "\n"
  );
  stdout.write(`${tag()} ${gray("'sair' ou Ctrl+D encerra; Ctrl+C manda SIGINT ao terminal remoto.")}\n`);

  const rl = readline.createInterface({ input: process.stdin });
  rl.setPrompt(gray("moshi> "));

  session.on("close", ({ code, why }) => {
    shutdown(
      0,
      red(`[moshi] sessão encerrada pelo servidor (código ${code}${why ? ": " + why : ""}).`)
    );
  });

  session.on("error", (err) => {
    stdout.write("\n" + red("[moshi] " + err.message) + "\n");
  });

  let chain = Promise.resolve();

  const handle = async (line) => {
    const trimmed = line.trim();
    if (EXIT_WORDS.has(trimmed)) {
      shutdown(0);
      return;
    }
    if (!trimmed) return;
    try {
      const { code, output } = await runCommand(session, sid, trimmed, { timeoutMs: opts.timeoutMs });
      if (output.trim()) stdout.write(output.trimEnd() + "\n");
      if (code !== 0) stdout.write(red(`→ código de saída ${code}`) + "\n");
    } catch (err) {
      stdout.write(red("moshi: " + err.message) + "\n");
    }
  };

  rl.on("line", (line) => {
    chain = chain
      .then(() => handle(line))
      .then(() => {
        if (!rl.closed) rl.prompt();
      })
      .catch(() => {
        if (!rl.closed) rl.prompt();
      });
  });

  rl.on("SIGINT", () => {
    try {
      session.write(sid, Buffer.from("\x03", "utf8"));
    } catch {
      /* sessão pode ter fechado */
    }
    rl.prompt();
  });

  rl.on("close", () => {
    if (!session.closed) {
      stdout.write("\n" + gray("[moshi] desanexado (Ctrl+D).") + "\n");
    }
    session.stopPing();
    session.close();
    process.exit(0);
  });

  rl.prompt();
}
