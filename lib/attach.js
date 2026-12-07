/** Modo interativo: transforma o terminal local em um terminal da sessão SSHX. */
import { parseSshxUrl } from "./url.js";
import { connectSession } from "./session.js";
import { banner, tag, gray, green, red } from "./style.js";

const DETACH = 0x1d; // Ctrl+]
const CLEAR_SCREEN = "\x1b[2J\x1b[H";

export async function attach(urlOrParsed, opts = {}) {
  const parsed = typeof urlOrParsed === "string" ? parseSshxUrl(urlOrParsed) : urlOrParsed;
  const { name = "moshi", preferNew = false, sid: wantSid } = opts;

  const stdin = process.stdin;
  const stdout = process.stdout;
  const isTTY = stdin.isTTY;

  const session = await connectSession(parsed, {
    name,
    autoReconnect: true,
    fullResync: true,
    queueInput: true,
  });

  session.on("reconnecting", ({ attempt }) => {
    stdout.write(
      "\n" + gray(`[moshi] conexão caiu — reconectando (tentativa ${attempt})...`) + "\n"
    );
  });
  session.on("reconnected", () => {
    if (isTTY) stdout.write(CLEAR_SCREEN);
    stdout.write(green("[moshi] reconectado.") + "\n");
    if (stdout.rows && stdout.columns) session.resize(sid, stdout.rows, stdout.columns);
  });

  let sid;
  if (wantSid != null) {
    sid = Number(wantSid);
    if (!session.shells.has(sid)) {
      const available = [...session.shells.keys()].map((n) => "#" + n).join(", ") || "nenhum";
      session.close();
      throw new Error(`terminal #${sid} não existe nesta sessão — disponíveis: ${available}`);
    }
    session.subscribe(sid);
  } else {
    sid = await session.ensureShell({ preferNew });
  }

  if (isTTY) {
    session.resize(sid, stdout.rows || 24, stdout.columns || 80);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
  }

  const onData = (id, data) => {
    if (Number(id) === Number(sid)) stdout.write(data);
  };
  session.on("data", onData);

  const onShells = (shells) => {
    if (!shells.has(sid)) {
      cleanup();
      stdout.write("\n" + red("[moshi] o terminal foi fechado na sessão.") + "\n");
      process.exit(0);
    }
  };
  session.on("shells", onShells);

  session.on("error", (err) => {
    stdout.write("\n" + red("[moshi] " + err.message) + "\n");
  });

  session.on("close", ({ code, why }) => {
    cleanup();
    stdout.write(
      "\n" + red(`[moshi] sessão encerrada pelo servidor (código ${code}${why ? ": " + why : ""}).`) + "\n"
    );
    process.exit(0);
  });

  let lastCtrlC = 0;

  function onStdin(chunk) {
    if (typeof chunk === "string" && chunk.charCodeAt(0) === DETACH) {
      cleanup();
      stdout.write("\n" + gray("[moshi] desanexado (Ctrl+]).") + "\n");
      process.exit(0);
    }
    if (typeof chunk === "string" && chunk.charCodeAt(0) === 3) {
      const now = Date.now();
      if (now - lastCtrlC < 900) {
        cleanup();
        stdout.write("\n" + gray("[moshi] encerrado (Ctrl+C).") + "\n");
        process.exit(0);
      }
      lastCtrlC = now;
    }
    try {
      session.write(sid, Buffer.from(chunk, "utf8"));
    } catch (err) {
      stdout.write("\n" + red("[moshi] " + err.message) + "\n");
    }
  }

  function onResize() {
    if (stdout.rows && stdout.columns) {
      session.resize(sid, stdout.rows, stdout.columns);
    }
  }

  function cleanup() {
    stdin.off("data", onStdin);
    stdout.off("resize", onResize);
    if (isTTY && stdin.isRaw) stdin.setRawMode(false);
    session.stopPing();
    session.close();
  }

  stdin.on("data", onStdin);
  if (isTTY) stdout.on("resize", onResize);

  if (isTTY) {
    stdout.write(banner() + "\n");
    const shells = [...session.shells.keys()].map((n) => "#" + n).join(", ");
    stdout.write(
      `${tag()} conectado ao terminal ${green("#" + sid)}` +
        (shells ? gray(` (terminais: ${shells} — use --shell <n> para escolher)`) : "") +
        gray(" — Ctrl+] ou Ctrl+C duas vezes para sair.") +
        "\n"
    );
  }
}
