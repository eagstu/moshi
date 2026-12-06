/**
 * Verificação de atualização e comando `moshi update`.
 *
 * A checagem consulta o package.json publicado no GitHub (com cache local
 * de 5 minutos para não atrasar os comandos sem esconder novidades por
 * muito tempo) e, se houver versão nova, o CLI mostra o aviso em amarelo.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { yellow, white, gray, red } from "./style.js";

const RAW_PACKAGE = "https://raw.githubusercontent.com/eagstu/moshi/main/package.json";
const RAW_INSTALLER = "https://raw.githubusercontent.com/eagstu/moshi/main/install.sh";
const RAW_INSTALLER_PS = "https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1";
const TTL_MS = 5 * 60 * 1000;

function cacheFile() {
  const home = process.env.MOSHI_HOME || path.join(os.homedir(), ".moshi");
  return path.join(home, "cache", "update.json");
}

function isNewer(latest, local) {
  const num = (s) => s.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const [a, b, c] = num(latest);
  const [x, y, z] = num(local);
  if (a !== x) return a > x;
  if (b !== y) return b > y;
  return c > z;
}

async function fetchLatest(timeoutMs = 2000) {
  const res = await fetch(`${RAW_PACKAGE}?t=${Date.now()}`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const pkg = await res.json();
  if (!pkg.version) throw new Error("resposta sem versão");
  return pkg.version;
}

/** Retorna a versão mais nova que a local, ou null. Nunca lança. */
export async function checkForUpdate(localVersion) {
  if (process.env.MOSHI_NO_UPDATE_CHECK) return null;
  try {
    const cache = JSON.parse(fs.readFileSync(cacheFile(), "utf8"));
    if (cache.latest && Date.now() - cache.checkedAt < TTL_MS) {
      return isNewer(cache.latest, localVersion) ? cache.latest : null;
    }
  } catch {
    /* sem cache */
  }
  try {
    const latest = await fetchLatest();
    try {
      fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
      fs.writeFileSync(cacheFile(), JSON.stringify({ checkedAt: Date.now(), latest }));
    } catch {
      /* cache é best-effort */
    }
    return isNewer(latest, localVersion) ? latest : null;
  } catch {
    return null;
  }
}

/** Imprime o aviso de atualização (em amarelo) se houver versão nova. */
export async function printUpdateNotice(pending) {
  try {
    const latest = await pending;
    if (latest) {
      process.stderr.write(
        yellow("An update is available! Install ") +
          white("v" + latest) +
          yellow(" with ") +
          white("moshi update") +
          "\n"
      );
    }
  } catch {
    /* silencioso */
  }
}

/** Baixa e executa o instalador oficial. Retorna o código de saída. */
export async function runUpdate() {
  console.log(gray("Atualizando o Moshi..."));
  if (process.platform === "win32") {
    const r = spawnSync(
      "powershell",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `irm ${RAW_INSTALLER_PS} | iex`],
      { stdio: "inherit" }
    );
    return r.status ?? 1;
  }
  for (const cmd of [`curl -fsSL ${RAW_INSTALLER} | sh`, `wget -qO- ${RAW_INSTALLER} | sh`]) {
    const r = spawnSync("sh", ["-c", cmd], { stdio: "inherit" });
    if (r.status === 0) return 0;
  }
  console.error(red("moshi: não foi possível baixar o instalador (curl/wget falharam)"));
  return 2;
}
