#!/bin/sh
# ============================================================
# Moshi — instalador automático
# Uso:  curl -fsSL https://raw.githubusercontent.com/eagstu/moshi/main/install.sh | sh
# Suporta: Ubuntu, Debian, Alpine Linux, Termux (Android), macOS
# ============================================================
set -u

REPO="eagstu/moshi"
BRANCH="main"
VERSION="v0.07-beta"
MOSHI_HOME="${MOSHI_HOME:-$HOME/.moshi}"

# ---------- cores ----------
if [ -t 1 ] && [ "${NO_COLOR:-}" = "" ]; then
  W='\033[1;37m'   # branco
  G='\033[90m'     # cinza
  LG='\033[92m'    # verde claro
  R='\033[91m'     # vermelho
  Y='\033[93m'     # amarelo
  N='\033[0m'
else
  W=''; G=''; LG=''; R=''; Y=''; N=''
fi

step() {
  printf "${G}%s... ${N}" "$1"
}

ok() {
  printf "${LG}%s${N}\n" "$1"
}

fail() {
  printf "${R}%s${N}\n" "$1"
  printf "\n${R}A instalação foi encerrada.${N}\n"
  exit 1
}

# ---------- cabeçalho ----------
printf "\n"
printf "${W}MOSHI${N} ${G}${VERSION}${N}\n"

# ---------- 1. Node.JS ----------
step "Checking Node.JS"
if ! command -v node >/dev/null 2>&1; then
  fail "não encontrado. Instale o Node.JS 18+ primeiro (https://nodejs.org)"
fi
NODE_VER="$(node --version 2>/dev/null)" || fail "não foi possível obter a versão do Node.JS"
NODE_MAJOR="$(printf '%s' "$NODE_VER" | sed 's/^v//' | cut -d. -f1)"
if [ "$NODE_MAJOR" -lt 18 ] 2>/dev/null; then
  fail "$NODE_VER — o Moshi precisa de Node.JS 18 ou superior"
fi
ok "$NODE_VER"

# ---------- 2. npm ----------
step "Checking npm"
if ! command -v npm >/dev/null 2>&1; then
  fail "npm não encontrado. Instale o Node.JS completo (inclui o npm)."
fi
ok "$(npm --version 2>/dev/null)"

# ---------- 3. download ----------
step "Downloading Moshi"
TMP="$(mktemp -d 2>/dev/null)" || TMP="/tmp/moshi-install-$$"
mkdir -p "$TMP"
TARBALL="$TMP/moshi.tar.gz"
URL="https://codeload.github.com/${REPO}/tar.gz/refs/heads/${BRANCH}"
if command -v curl >/dev/null 2>&1; then
  curl -fsSL "$URL" -o "$TARBALL" || fail "falha ao baixar ${URL}"
elif command -v wget >/dev/null 2>&1; then
  wget -qO "$TARBALL" "$URL" || fail "falha ao baixar ${URL}"
else
  fail "nem curl nem wget foram encontrados. Instale um dos dois."
fi
[ -s "$TARBALL" ] || fail "download veio vazio"
mkdir -p "$MOSHI_HOME"
tar -xzf "$TARBALL" -C "$TMP" || fail "falha ao extrair o pacote"
SRC="$(find "$TMP" -maxdepth 1 -type d -name 'moshi-*' | head -n 1)"
[ -n "$SRC" ] || fail "estrutura do pacote inesperada"
rm -rf "$MOSHI_HOME/app"
mkdir -p "$MOSHI_HOME/app"
cp -r "$SRC"/. "$MOSHI_HOME/app/" || fail "falha ao copiar os arquivos"
rm -rf "$TMP"
ok "ok"

# ---------- 4. dependências ----------
step "Installing dependencies"
( cd "$MOSHI_HOME/app" && npm install --omit=dev --no-audit --no-fund --loglevel=error ) \
  || fail "npm install falhou"
ok "ok"

# ---------- 5. comando global ----------
step "Creating 'moshi' command"
chmod +x "$MOSHI_HOME/app/bin/moshi.js" 2>/dev/null

BIN_DIR=""
for candidate in "${TERMUX_PREFIX:-}/bin" "/usr/local/bin" "$HOME/.local/bin" "$HOME/bin"; do
  [ -n "$candidate" ] || continue
  if mkdir -p "$candidate" 2>/dev/null && [ -w "$candidate" ]; then
    BIN_DIR="$candidate"
    break
  fi
done
if [ -z "$BIN_DIR" ]; then
  BIN_DIR="$MOSHI_HOME/bin"
  mkdir -p "$BIN_DIR"
fi
ln -sf "$MOSHI_HOME/app/bin/moshi.js" "$BIN_DIR/moshi"
ok "$BIN_DIR/moshi"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    printf "\n${Y}Atenção: adicione %s ao seu PATH:${N}\n" "$BIN_DIR"
    printf "${Y}  echo 'export PATH=\"%s:\$PATH\"' >> ~/.profile && source ~/.profile${N}\n" "$BIN_DIR"
    ;;
esac

# ---------- 6. verificação ----------
step "Verifying installation"
VERIFY="$(node "$MOSHI_HOME/app/bin/moshi.js" --help 2>/dev/null | head -n 1)"
[ -n "$VERIFY" ] || fail "o comando moshi não respondeu"
ok "ok"

printf "\n"
printf "${W}MOSHI ${G}${VERSION} instalado com sucesso!${N}\n"
printf "${G}Comece com:${N}\n"
printf "  ${W}moshi --help${N}\n"
printf "  ${W}moshi \"https://sshx.io/s/ID#chave\" \"uname -a\"${N}\n"
printf "\n"
