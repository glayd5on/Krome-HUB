# Hub do Editor no servidor (Railway). Local no Mac/Windows continua com as ferramentas de bin/.
FROM node:22-bookworm-slim

# FFmpeg + ffprobe do Debian; yt-dlp com curl_cffi (o TikTok exige) num venv do Python.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/yt-dlp \
 && /opt/yt-dlp/bin/pip install --no-cache-dir -U "yt-dlp[default,curl-cffi]"
ENV PATH="/opt/yt-dlp/bin:$PATH"

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js ./
COPY public ./public
COPY shared ./shared
COPY src ./src

# Sem senha, o endereço abre direto no HUB. Para pedir senha, defina HUB_PASSWORD
# nas variáveis do Railway (nunca na imagem).
# DATA_DIR guarda a sessão do Instagram: monte um volume nesse caminho.
# O Railway define PORT; 3000 é só o padrão.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data
EXPOSE 3000

# Roda como root: os volumes do Railway são montados como root e o app grava em DATA_DIR.
CMD ["node", "server.js"]
