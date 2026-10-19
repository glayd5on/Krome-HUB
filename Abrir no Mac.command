#!/bin/bash
# Abre o Hub do Editor no Mac: dê dois cliques neste arquivo.
cd "$(dirname "$0")"

# Arquivos que chegam pela internet ficam "em quarentena" no macOS;
# libera os desta pasta para as ferramentas incluídas poderem rodar.
xattr -dr com.apple.quarantine . 2>/dev/null

ARCH="$(uname -m)"
[ "$ARCH" = "x86_64" ] && ARCH="x64"
NODE="bin/mac-$ARCH/node"

if [ -x "$NODE" ]; then
  chmod +x "bin/mac-$ARCH/"* 2>/dev/null
else
  # Sem as ferramentas da pasta para este Mac: usa o que estiver instalado.
  export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
  NODE="$(command -v node)"
fi

if [ -z "$NODE" ]; then
  echo
  echo "  Este Mac precisa do Node.js 22 ou mais novo: https://nodejs.org"
  echo "  (As ferramentas incluídas na pasta são para Macs com chip Apple, M1 em diante.)"
  echo
  read -n 1 -s -r -p "  Pressione qualquer tecla para fechar."
  exit 1
fi

# O servidor abre o navegador sozinho assim que estiver pronto.
exec "$NODE" server.js --open
