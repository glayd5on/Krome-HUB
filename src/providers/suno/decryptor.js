import { HttpError, upstreamError } from '../../http/errors.js';
import { fetchOk, fetchWithTimeout } from '../../lib/net.js';

/** Suno's public playback license returns keys wrapped with its guest token. */
export const RIGHTS_URL = 'https://studio-api-prod.suno.com/api/mango/rights';
const AUDIO_CDN = 'https://d2lwuy8qc234o3.cloudfront.net/1/clip/';
const AES_BLOCK_BYTES = 16;
const GCM_IV_BYTES = 12;

/**
 * Downloads a song's protected audio stream and decrypts it into a playable
 * M4A. The content key and IV are AES-GCM wrapped with a key derived from
 * the guest token; the audio itself is AES-CTR encrypted.
 */
export async function decryptSunoAudio(id, { access } = {}) {
  const rights = await fetchRights(id, access);
  try {
    const userKey = await deriveUserKey(rights.glt);
    const [rawKey, iv] = await Promise.all([
      unwrap(rights.key, id, userKey),
      unwrap(rights.iv, id, userKey),
    ]);
    if (![16, 24, 32].includes(rawKey.length) || iv.length !== AES_BLOCK_BYTES) {
      throw upstreamError('O serviço de áudio retornou uma chave ou IV inválido.', { code: 'SUNO_DECRYPT_FAILED' });
    }

    const contentKey = await crypto.subtle.importKey('raw', rawKey, 'AES-CTR', false, ['decrypt']);
    const counter = new Uint8Array(AES_BLOCK_BYTES);
    counter.set(iv);

    const response = await fetchOk(`${AUDIO_CDN}${id}.m4a`, {
      headers: { Origin: 'https://suno.com', Referer: 'https://suno.com/' },
      timeoutMs: 120_000,
    });
    const encrypted = new Uint8Array(await response.arrayBuffer());

    // CTR is a stream mode: the whole file, partial last block included, decrypts in one call.
    const audio = await crypto.subtle.decrypt({ name: 'AES-CTR', counter, length: 128 }, contentKey, encrypted);
    const bytes = Buffer.from(audio);
    if (bytes.length < 12 || bytes.toString('ascii', 4, 8) !== 'ftyp') {
      throw upstreamError('O áudio recebido do Suno não é um M4A válido.', { code: 'SUNO_INVALID_AUDIO' });
    }
    return bytes;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw upstreamError('Não foi possível descriptografar o áudio recebido do Suno.', {
      code: 'SUNO_DECRYPT_FAILED', cause: error,
    });
  }
}

async function fetchRights(id, access) {
  const request = access ? access.request.bind(access) : fetchWithTimeout;
  const response = await request(RIGHTS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://suno.com',
      Referer: 'https://suno.com/',
    },
    body: JSON.stringify({ content_params: { content_id: id, content_type: 'clip' } }),
  });

  if (response.status === 401 || response.status === 403) {
    throw new HttpError(502, 'O Suno recusou a autorização de reprodução desta música. Confira se ela está pública.', {
      code: 'SUNO_ACCESS_DENIED',
    });
  }

  if (response.status === 400 || response.status === 404) {
    throw new HttpError(404, 'Música não encontrada ou privada.');
  }
  if (!response.ok) {
    throw upstreamError(`O serviço de chaves de áudio respondeu HTTP ${response.status}.`);
  }

  const rights = await response.json().catch(() => {
    throw upstreamError('O serviço de chaves de áudio retornou uma resposta inválida.');
  });
  if (!rights || !rights.key || !rights.iv || !rights.glt) {
    throw upstreamError('O serviço de chaves de áudio respondeu sem as chaves esperadas.');
  }
  return rights;
}

async function deriveUserKey(guestToken) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(guestToken));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['decrypt']);
}

/** Unwraps base64url(iv ‖ ciphertext ‖ tag), authenticated with the song id. */
async function unwrap(wrappedValue, id, userKey) {
  const wrapped = Buffer.from(wrappedValue, 'base64url');
  if (wrapped.length <= GCM_IV_BYTES + AES_BLOCK_BYTES) {
    throw upstreamError('Chave de áudio incompleta.');
  }

  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: wrapped.subarray(0, GCM_IV_BYTES), additionalData: new TextEncoder().encode(id) },
    userKey,
    wrapped.subarray(GCM_IV_BYTES),
  );
  return new Uint8Array(raw);
}
