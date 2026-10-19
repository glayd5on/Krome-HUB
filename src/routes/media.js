import { Router } from 'express';

/** Link analysis and the Suno audio preview stream. */
export function mediaRouter({ providers }) {
  const router = Router();

  /** Works for any supported platform; the response says which one owns the link. */
  router.post('/resolve', async (req, res) => {
    const { provider, url } = providers.match(req.body?.url);
    res.json(await provider.resolve(url));
  });

  /** Decrypted Suno audio for the <audio> player, with Range support for seeking. */
  router.get('/suno/:id/stream', async (req, res) => {
    const audio = await providers.get('suno').loadAudio(req.params.id);
    const ranges = req.range(audio.length, { combine: true });

    res.set({ 'Accept-Ranges': 'bytes', 'Content-Type': 'audio/mp4', 'Cache-Control': 'no-store' });

    if (ranges === -1) {
      return res.status(416).set('Content-Range', `bytes */${audio.length}`).end();
    }
    if (!Array.isArray(ranges) || ranges.type !== 'bytes' || ranges.length !== 1) {
      return res.send(audio); // no (or unusable) Range header: whole file
    }

    const [{ start, end }] = ranges;
    res.status(206)
      .set('Content-Range', `bytes ${start}-${end}/${audio.length}`)
      .send(audio.subarray(start, end + 1));
  });

  return router;
}
