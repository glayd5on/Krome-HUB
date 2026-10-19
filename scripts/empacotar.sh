#!/bin/bash
#
# Gera "Hub do Editor.zip" pronto para mandar para qualquer pessoa: só o app,
# as ferramentas de bin/ e o LEIA-ME. Ficam de fora a sessão do Instagram
# (data/), testes, scripts e qualquer outro projeto guardado nesta pasta.
#
# Uso (no Mac):  bash scripts/empacotar.sh
set -euo pipefail

NAME="Hub do Editor"
cd "$(dirname "$0")/.."

if [ ! -x bin/mac-arm64/node ] || [ ! -f bin/win-x64/node.exe ]; then
  echo "Faltam as ferramentas em bin/. Rode antes: bash scripts/baixar-ferramentas.sh" >&2
  exit 1
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir "$STAGE/$NAME"

rsync -a \
  --exclude '._*' --exclude '.DS_Store' --exclude '.yt-dlp-atualizado' \
  "Abrir no Mac.command" "Abrir no Windows.bat" LEIA-ME.txt README.md \
  package.json package-lock.json server.js \
  bin node_modules public shared src \
  "$STAGE/$NAME/"

xattr -cr "$STAGE/$NAME" 2>/dev/null || true
rm -f "$NAME.zip"
# ditto keeps the executable bits (Node, FFmpeg, the .command), so it opens with a double click.
ditto -c -k --norsrc --keepParent "$STAGE/$NAME" "$NAME.zip"

echo "Pronto: $(pwd)/$NAME.zip ($(du -h "$NAME.zip" | cut -f1))"
