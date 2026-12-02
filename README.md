# Hub do Editor

UX Design por Glaydson Andrade.

Central local de downloads para **Suno AI**, **YouTube**, **Instagram**, **TikTok** e **Pinterest**.
Roda no seu computador (FFmpeg + yt-dlp) e abre no navegador em `http://localhost:3000`.

## Como iniciar

A pasta já traz Node.js, FFmpeg e yt-dlp em `bin/` (Mac com chip Apple e Windows): **não precisa instalar nada.**

- **Mac:** dê dois cliques em `Abrir no Mac.command`.
- **Windows:** dê dois cliques em `Abrir no Windows.bat`.
- **Terminal:** `npm start`. Use `npm run dev` para reiniciar automaticamente ao editar o código.

O servidor abre o navegador sozinho. O rodapé da página mostra as versões do FFmpeg e do yt-dlp encontradas (ou o que está faltando).

### Ferramentas incluídas

| Pasta | Conteúdo |
|---|---|
| `bin/mac-arm64/` | Node.js 24, FFmpeg + ffprobe 9, yt-dlp (Macs com chip Apple) |
| `bin/win-x64/` | os mesmos, para Windows |
| `bin/licencas/` | licenças (Node.js MIT, FFmpeg GPL, yt-dlp Unlicense) |

O servidor coloca a pasta do sistema atual na frente do PATH, então o yt-dlp também encontra o FFmpeg e o Node.js dali. O yt-dlp incluído se atualiza sozinho uma vez por semana (`yt-dlp -U`), porque o YouTube muda com frequência. Sem a pasta `bin/` (por exemplo num Mac Intel), o HUB usa Node.js 22.12+, FFmpeg e yt-dlp instalados no computador; o TikTok precisa do `curl_cffi` no yt-dlp (`pip install -U "yt-dlp[default,curl-cffi]"`).

### Enviar para outra pessoa

```bash
bash scripts/baixar-ferramentas.sh   # baixa/atualiza as ferramentas em bin/, conferindo cada arquivo
bash scripts/empacotar.sh            # gera "Hub do Editor.zip" só com o app (sem dados pessoais)
```

Quem recebe só extrai o `.zip` e segue o `LEIA-ME.txt`.

## O que dá para fazer

**Qualquer link, qualquer aba.** Cole um link em qualquer aba: o HUB reconhece a plataforma e abre a aba certa.

**Suno AI:** player para ouvir antes, letra, prévia do vídeo e downloads em MP3 320 kbps (com capa, letra e tags ID3 que o celular e o iTunes leem), WAV, M4A original, vídeo, capa, letra `.txt` ou pacote ZIP.

O motor Suno obtém a autorização de reprodução pública diretamente do Suno e descriptografa o áudio neste computador. A análise e os downloads funcionam dentro do HUB; o serviço pode recusar músicas privadas ou indisponíveis.

**YouTube, Instagram, TikTok e Pinterest**

No Pinterest, cole o endereço de um Pin público ou um link curto `pin.it`. Pins de vídeo podem ser baixados em MP4 e Pins de imagem em JPG.
- **Vídeo MP4** na maior resolução disponível (até 4K no YouTube).
- **Qualidade:**
  - *Original*: o codec da plataforma (AV1/VP9 no YouTube), com máxima qualidade.
  - *Pronto pra edição*: H.264 + AAC, que abre direto no Premiere e no DaVinci. Só é convertido o que precisa, e a resolução é mantida.
- **Trecho:** baixe só de `1:00` a `1:20`, por exemplo. O corte é exato (o trecho sai em H.264).
- **Áudio MP3** 320 kbps, **capa JPG**, ou **pacote ZIP** (vídeo + MP3 + capa + `info.txt`).
- **Instagram com login:** alguns Reels exigem sessão. Cole os cookies em *Configurar sessão*. Eles ficam só neste computador (`data/`). Use uma conta secundária.

**Fila de downloads.** Tudo entra numa fila com barra de progresso, velocidade e tempo restante; é possível cancelar a qualquer momento e o arquivo é salvo automaticamente quando fica pronto. Em *Adicionar vários links de uma vez* dá para colar uma lista (misturando plataformas). A fila continua mesmo se a página for recarregada, e os arquivos prontos ficam disponíveis por 1 hora.

## Segurança

No computador, o servidor só aceita conexões **desta máquina** (`127.0.0.1`) e recusa pedidos vindos de outros sites. Assim, uma página aberta no navegador não consegue usar o HUB nem trocar seus cookies. Textos vindos da internet (títulos, legendas) são sempre exibidos como texto, nunca como HTML.

No servidor, o endereço abre direto no HUB, sem senha: **qualquer pessoa com o link** pode baixar pelo seu servidor (gastando o seu tráfego) e trocar ou apagar a sessão do Instagram. Pedidos vindos de outros sites continuam recusados. Se quiser uma senha, defina `HUB_PASSWORD`: a página passa a pedir login (cookie de sessão `HttpOnly`, `Secure` e `SameSite=Strict`, válido por 30 dias; depois de 10 senhas erradas, o mesmo IP espera 15 minutos).

## Deploy (Railway)

O mesmo código roda no Railway pelo `Dockerfile`, que instala FFmpeg, ffprobe e yt-dlp (com `curl_cffi`) no Linux. A pasta `bin/` não vai para o servidor; o modo local no Mac/Windows continua igual.

1. No Railway, **New Project → Deploy from GitHub repo** e escolha o repositório do HUB. O `railway.json` já diz para usar o `Dockerfile`, checar `/healthz` e rodar 1 réplica (a fila de downloads fica na memória).
2. Não precisa criar variáveis: `HOST=0.0.0.0` e `DATA_DIR=/data` já vêm do `Dockerfile`, e o Railway define `PORT` sozinho. (Opcional: `HUB_PASSWORD` para pedir senha.)
3. Em **Settings → Volumes** (ou clique com o botão direito no serviço → *Attach volume*), crie um volume montado em `/data`. É lá que fica a sessão do Instagram; sem volume ela some a cada deploy.
4. Em **Settings → Networking**, clique em **Generate Domain** e abra o endereço `https://…up.railway.app`. O HUB abre direto.

| Variável | Local (padrão) | Servidor |
|---|---|---|
| `HUB_PASSWORD` | vazia: só esta máquina acessa | opcional: vazia abre direto; com valor, pede senha |
| `HOST` | `127.0.0.1` | `0.0.0.0` |
| `PORT` | `3000` | definida pelo Railway |
| `DATA_DIR` | `./data` | `/data` (o volume) |

**Usar em equipe:** é só mandar o link. Cada navegador tem a sua própria fila de downloads (ninguém vê nem cancela o download do outro). A sessão do Instagram é uma só para todos, e o servidor baixa 2 arquivos por vez no total; os demais esperam na fila. Um novo deploy limpa as filas.

Para atualizar o yt-dlp quando o YouTube mudar, faça um novo deploy (**Redeploy**): a imagem instala a versão mais recente.

> **Atenção:** YouTube e Instagram costumam bloquear IPs de datacenter (como os do Railway). É comum aparecer "confirme que você não é um robô" ou pedido de login, mesmo com links que funcionam no computador. A sessão do Instagram ajuda; para o YouTube, pode não haver saída. Também conta o **tráfego de saída**: cada vídeo é baixado pelo servidor e enviado de novo para o seu navegador, e o Railway cobra por GB de egress. Vídeos em 4K e pacotes ZIP pesam rápido na conta.

## Estrutura do código

```
server.js                 inicialização (ferramentas da pasta bin/, fila, providers, HTTP)
shared/format.js          tempo, trechos e resolução — usado pelo servidor e pelo navegador
src/
  app.js                  camada HTTP (Express)
  config.js
  http/                   erros padronizados, guarda "só local" e login com senha (servidor)
  routes/                 /api/resolve, /api/jobs (+ eventos SSE), sessão, Suno stream
  jobs/JobQueue.js        fila com concorrência, progresso, cancelamento e expiração
  providers/
    index.js              contrato Provider + detecção da plataforma pelo link
    suno/                 links, metadados, descriptografia e formatos do Suno
    media/                fábrica yt-dlp + YouTube, Instagram, TikTok, cookies
  media/                  ffmpeg, yt-dlp, tags ID3, ZIP em streaming, imagens
  lib/                    processos, cache TTL, nomes de arquivo, rede
public/
  index.html              layout + <template>s reutilizáveis
  style.css               visual preto e branco no padrão dos sites da Apple
  js/                     módulos ES: navegação infinita, páginas, pontos que formam as logos, fila, sessão do Instagram…
test/                     node --test (unidade + integração HTTP)
```

Para adicionar uma nova plataforma suportada pelo yt-dlp, basta um arquivo em `src/providers/media/` (reconhecimento do link + formato preferido), uma linha em `providers/index.js` e uma entrada em `public/js/platforms.js`.

## Testes

```bash
npm test
```

## Aviso

Baixe apenas conteúdo que você tem direito de usar. A aba Suno depende do serviço de reprodução do próprio Suno, cujo contrato pode mudar. Para uso comercial, o caminho mais seguro é baixar suas próprias faixas pela sua conta do Suno.
