#!/bin/bash
#
# Baixa para bin/ as ferramentas que o Hub do Editor usa, para a pasta
# funcionar em qualquer computador sem instalar nada:
#
#   bin/mac-arm64/   Macs com chip Apple (M1 em diante)
#   bin/win-x64/     Windows
#
# Tudo vem de fontes oficiais e é conferido antes de ser usado:
#   Node.js  nodejs.org                  soma SHA-256 publicada
#   yt-dlp   github.com/yt-dlp/yt-dlp    soma SHA-256 publicada
#   FFmpeg   ffmpeg.martin-riedl.de      assinatura da Apple (Mac)
#            gyan.dev                    soma SHA-256 publicada (Windows)
#
# Uso (no Mac):  bash scripts/baixar-ferramentas.sh
set -euo pipefail

NODE_VERSION="v24.22.0"
YTDLP_RELEASES="https://github.com/yt-dlp/yt-dlp/releases/latest/download"

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
MAC="$ROOT/bin/mac-arm64"
WIN="$ROOT/bin/win-x64"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$MAC" "$WIN" "$ROOT/bin/licencas"

fetch() {
  curl -fL --retry 3 --progress-bar -o "$2" "$1"
}

expect_sha256() { # arquivo soma-esperada
  local actual
  actual="$(shasum -a 256 "$1" | cut -d' ' -f1)"
  if [ -z "$2" ] || [ "$actual" != "$2" ]; then
    echo "ERRO: a soma de verificação de $(basename "$1") não confere. Nada foi instalado." >&2
    exit 1
  fi
}

sum_from() { # arquivo-de-somas nome
  grep -E "[[:space:]]\*?$2\$" "$1" | head -1 | cut -d' ' -f1
}

echo "==> Node.js $NODE_VERSION"
fetch "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" "$WORK/node.sums"
for target in darwin-arm64.tar.gz win-x64.zip; do
  file="node-$NODE_VERSION-$target"
  fetch "https://nodejs.org/dist/$NODE_VERSION/$file" "$WORK/$file"
  expect_sha256 "$WORK/$file" "$(sum_from "$WORK/node.sums" "$file")"
done
tar -xzf "$WORK/node-$NODE_VERSION-darwin-arm64.tar.gz" -C "$WORK"
cp "$WORK/node-$NODE_VERSION-darwin-arm64/bin/node" "$MAC/node"
unzip -q -o -j "$WORK/node-$NODE_VERSION-win-x64.zip" "node-$NODE_VERSION-win-x64/node.exe" -d "$WIN"
cp "$WORK/node-$NODE_VERSION-darwin-arm64/LICENSE" "$ROOT/bin/licencas/node.txt"

echo "==> yt-dlp"
fetch "$YTDLP_RELEASES/SHA2-256SUMS" "$WORK/ytdlp.sums"
for file in yt-dlp_macos yt-dlp.exe; do
  fetch "$YTDLP_RELEASES/$file" "$WORK/$file"
  expect_sha256 "$WORK/$file" "$(sum_from "$WORK/ytdlp.sums" "$file")"
done
cp "$WORK/yt-dlp_macos" "$MAC/yt-dlp"
cp "$WORK/yt-dlp.exe" "$WIN/yt-dlp.exe"
fetch "https://raw.githubusercontent.com/yt-dlp/yt-dlp/master/LICENSE" "$ROOT/bin/licencas/yt-dlp.txt"

echo "==> FFmpeg para Mac (builds assinados e notarizados de Martin Riedl)"
for tool in ffmpeg ffprobe; do
  fetch "https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/$tool.zip" "$WORK/mac-$tool.zip"
  mkdir -p "$WORK/mac-$tool"
  unzip -q -o "$WORK/mac-$tool.zip" -d "$WORK/mac-$tool"
  binary="$(find "$WORK/mac-$tool" -type f -name "$tool" | head -1)"
  if ! codesign --verify --strict "$binary" 2>/dev/null; then
    echo "ERRO: a assinatura do $tool para Mac não é válida. Nada foi instalado." >&2
    exit 1
  fi
  cp "$binary" "$MAC/$tool"
done

echo "==> FFmpeg para Windows (gyan.dev, versão essentials)"
fetch "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.7z" "$WORK/ffmpeg-win.7z"
fetch "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.7z.sha256" "$WORK/ffmpeg-win.sha256"
expect_sha256 "$WORK/ffmpeg-win.7z" "$(tr -d '[:space:]' < "$WORK/ffmpeg-win.sha256")"
mkdir -p "$WORK/win-ffmpeg"
tar -xf "$WORK/ffmpeg-win.7z" -C "$WORK/win-ffmpeg"
find "$WORK/win-ffmpeg" -type f \( -name ffmpeg.exe -o -name ffprobe.exe \) -exec cp {} "$WIN/" \;
find "$WORK/win-ffmpeg" -maxdepth 2 -type f -name LICENSE -exec cp {} "$ROOT/bin/licencas/ffmpeg.txt" \;

chmod +x "$MAC"/*
xattr -cr "$ROOT/bin" 2>/dev/null || true

echo
echo "Pronto. Versões instaladas:"
echo "  Node.js  $("$MAC/node" --version)"
echo "  FFmpeg   $("$MAC/ffmpeg" -version | head -1 | cut -d' ' -f3)"
echo "  yt-dlp   $("$MAC/yt-dlp" --version)"
du -sh "$MAC" "$WIN"
