/** Parser de URLs de sessão SSHX: https://host/s/<id>#<key>[,<senha-de-escrita>] */
export function parseSshxUrl(input) {
  let url;
  try {
    url = new URL(String(input).trim());
  } catch {
    throw new Error(`URL inválida: ${input}`);
  }

  const match = url.pathname.match(/\/s\/([^/]+?)\/?$/);
  if (!match) {
    throw new Error("A URL precisa apontar para uma sessão: https://host/s/<id>#<chave>");
  }

  const fragment = decodeURIComponent(url.hash.replace(/^#/, ""));
  const [key, writePassword] = fragment.split(",");
  if (!key) {
    throw new Error("A URL está sem a chave de criptografia no fragmento (#chave)");
  }

  const secure = url.protocol === "https:" || url.protocol === "wss:";
  const proto = secure ? "wss" : "ws";
  return {
    host: url.host,
    id: match[1],
    key,
    writePassword: writePassword ? writePassword : null,
    wsUrl: `${proto}://${url.host}/api/s/${match[1]}`,
    pageUrl: `${secure ? "https" : "http"}://${url.host}/s/${match[1]}#${key}${writePassword ? "," + writePassword : ""}`,
  };
}
