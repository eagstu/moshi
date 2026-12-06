/**
 * Identidade visual do CLI — a mesma paleta do instalador:
 * branco (destaque), cinza (etapas/texto), verde claro (sucesso),
 * vermelho (erro) e amarelo (aviso).
 */
export const VERSION = "0.0.2";
export const DISPLAY_VERSION = "v0.08-beta";

const enabled = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

const CODES = {
  white: "\x1b[1;37m",
  gray: "\x1b[90m",
  green: "\x1b[92m",
  red: "\x1b[91m",
  yellow: "\x1b[93m",
};
const RESET = "\x1b[0m";

export function paint(text, color) {
  return enabled ? CODES[color] + text + RESET : text;
}

export const white = (t) => paint(t, "white");
export const gray = (t) => paint(t, "gray");
export const green = (t) => paint(t, "green");
export const red = (t) => paint(t, "red");
export const yellow = (t) => paint(t, "yellow");

export function banner() {
  return `${white("MOSHI")} ${gray(DISPLAY_VERSION)}`;
}

export function tag() {
  return gray("[moshi]");
}
