import { BROWSER_USER_AGENT, fetchWithTimeout } from '../../lib/net.js';
import { songUrl } from './urls.js';
import { notFound, upstreamError } from '../../http/errors.js';

/** The public song API used by Suno's own player when page data is unavailable. */
const CLIP_API = 'https://studio-api-prod.suno.com/api/clip/';
const VIDEO_CDN = 'https://cdn1.suno.ai/';
const COVER_CDN = 'https://cdn2.suno.ai/';

/** Next.js streams page data as `self.__next_f.push([n, "<escaped JSON>"])` chunks. */
const RSC_CHUNK = /self\.__next_f\.push\(\[\d+,\s*"((?:[^"\\]|\\.)*)"\]\)/g;

/** Scrapes a public song page into the metadata the HUB needs. */
export async function fetchSongMetadata(id) {
  const pageUrl = songUrl(id);
  const html = await fetchSongPage(pageUrl);
  const clip = extractClip(html, id) ?? await fetchPublicClip(id);
  const page = parsePageTags(html);

  const tags = splitTags(clip.display_tags ?? clip.metadata?.tags);
  const lyrics = clip.metadata?.prompt?.trim() ?? '';
  const isInstrumental = /\[instrumental\]/i.test(lyrics)
    || (!lyrics && tags.some((tag) => /instrumental/i.test(tag)));

  return {
    provider: 'suno',
    id,
    url: pageUrl,
    title: clip.title || page.title || `Música ${id.slice(0, 8)}`,
    author: clip.display_name || page.author || 'Artista Suno',
    authorHandle: clip.handle ?? null,
    duration: Math.round(Number(clip.metadata?.duration)) || null,
    thumbnail: clip.image_large_url || clip.image_url || page.cover || `${COVER_CDN}image_large_${id}.jpeg`,
    lyrics: isInstrumental ? '' : lyrics,
    isInstrumental,
    tags,
    modelVersion: clip.major_model_version || null,
    videoUrl: clip.video_url || await findVideo(id),
    plays: clip.play_count ?? null,
    likes: clip.upvote_count ?? null,
  };
}

async function fetchSongPage(pageUrl) {
  const direct = await fetchText(pageUrl, {
    headers: {
      'User-Agent': BROWSER_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  });
  if (direct.length >= 500 && !/<title>\s*(Just a moment|Attention Required|Access Denied)/i.test(direct)) return direct;
  return '';
}

async function fetchPublicClip(id) {
  let response;
  try {
    response = await fetchWithTimeout(CLIP_API + encodeURIComponent(id), {
      headers: { Accept: 'application/json', Origin: 'https://suno.com', Referer: 'https://suno.com/' },
    });
  } catch (error) {
    throw upstreamError('Não foi possível consultar os metadados públicos no Suno. Tente novamente.', { cause: error });
  }
  if (response.status === 400 || response.status === 404) {
    await response.body?.cancel();
    throw notFound('Não foi possível ler esta música. Confira se o link abre publicamente no Suno.');
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw upstreamError(`O serviço público de metadados do Suno respondeu HTTP ${response.status}. Tente novamente.`);
  }
  const clip = await response.json().catch(() => null);
  if (typeof clip?.id !== 'string' || clip.id.toLowerCase() !== id.toLowerCase()
    || clip.entity_type !== 'song_schema') {
    throw upstreamError('O serviço público de metadados do Suno retornou dados inválidos para esta música.');
  }
  return clip;
}

async function fetchText(url, options) {
  try {
    const response = await fetchWithTimeout(url, options);
    return response.ok ? await response.text() : '';
  } catch (error) {
    console.warn(`[suno] ${new URL(url).hostname}: ${error.message}`);
    return '';
  }
}

/** Public song data can be a legacy clip or a dehydrated query in the Flight payload. */
function extractClip(html, id) {
  const chunks = [];
  for (const [, escaped] of html.matchAll(RSC_CHUNK)) {
    try {
      chunks.push(JSON.parse(`"${escaped}"`));
    } catch {
      // A malformed script chunk must not hide a later valid record.
    }
  }
  const payload = chunks.join('');
  const records = new Map();
  for (const match of payload.matchAll(/(?:^|\n)([0-9a-f]+):[JILHM]?([\[{])/gi)) {
    const start = match.index + match[0].length - 1;
    const value = readJsonContainer(payload, start);
    if (value) records.set(match[1].toLowerCase(), value);
  }

  const matchesId = (clip) => typeof clip?.id === 'string' && clip.id.toLowerCase() === id.toLowerCase();
  const pending = [...records.values()];
  const visited = new Set();
  while (pending.length) {
    const node = resolveReference(pending.pop(), records);
    if (!node || typeof node !== 'object' || visited.has(node)) continue;
    visited.add(node);

    const clip = resolveReference(node.clip, records);
    if (matchesId(clip)) return resolveClipReferences(clip, records);

    const queryKey = resolveReference(node.queryKey, records);
    const state = resolveReference(node.state, records);
    const data = resolveReference(state?.data, records);
    const songQuery = Array.isArray(queryKey) && queryKey.some((entry) => {
      const query = resolveReference(entry, records);
      return query?.scope === 'clips' && query.entity === 'clips'
        && typeof query.clipId === 'string' && query.clipId.toLowerCase() === id.toLowerCase();
    });
    if (songQuery && state?.status === 'success' && matchesId(data) && data.entity_type === 'song_schema') {
      return resolveClipReferences(data, records);
    }

    pending.push(...Object.values(node));
  }
  return null;
}

/** Reads one JSON object/array without executing the page's scripts. */
function readJsonContainer(text, start) {
  let depth = 0;
  let inString = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === '\\') index += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === '{' || char === '[') {
      depth += 1;
    } else if ((char === '}' || char === ']') && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, index + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Flight may keep a query's data or metadata in another numbered record. */
function resolveReference(value, records) {
  const visited = new Set();
  while (typeof value === 'string') {
    const reference = /^\$[LSH]?([0-9a-f]+)$/i.exec(value)?.[1].toLowerCase();
    if (!reference || visited.has(reference) || !records.has(reference)) break;
    visited.add(reference);
    value = records.get(reference);
  }
  return value;
}

function resolveClipReferences(value, records, visited = new Set()) {
  const resolved = resolveReference(value, records);
  if (!resolved || typeof resolved !== 'object' || visited.has(resolved)) return resolved;
  const nextVisited = new Set(visited).add(resolved);
  if (Array.isArray(resolved)) {
    return resolved.map((item) => resolveClipReferences(item, records, nextVisited));
  }
  return Object.fromEntries(Object.entries(resolved).map(([key, item]) => (
    [key, resolveClipReferences(item, records, nextVisited)]
  )));
}

/** Fallback when the RSC payload is missing: `<title>Song by Artist | Suno</title>` and og:image. */
function parsePageTags(html) {
  const pageTitle = /<title>([^<]+)<\/title>/i.exec(html)?.[1].replace(/\|\s*Suno\s*$/i, '').trim();
  const [, title, author] = /^(.*?)\s+by\s+@?(\S+)/i.exec(pageTitle ?? '') ?? [null, pageTitle];
  const cover = /<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i.exec(html)?.[1];
  return { title, author, cover };
}

/** Older songs don't list their video in the page, but it may still exist on the CDN. */
async function findVideo(id) {
  const candidate = `${VIDEO_CDN}${id}.mp4`;
  try {
    const response = await fetchWithTimeout(candidate, { method: 'HEAD', timeoutMs: 5_000 });
    return response.ok && response.headers.get('content-type')?.includes('mp4') ? candidate : null;
  } catch {
    return null;
  }
}

function splitTags(value) {
  return String(value ?? '').split(',').map((tag) => tag.trim()).filter(Boolean);
}
