import { Router } from 'express';

/** Engine status and the Instagram session (cookies) used for login-only content. */
export function systemRouter({ tools, instagramCookies, server = false, login = false }) {
  const router = Router();

  router.get('/health', (req, res) => {
    res.json({ tools, server, login });
  });

  router.get('/instagram/session', async (req, res) => {
    res.json(await instagramCookies.status());
  });

  router.put('/instagram/session', async (req, res) => {
    await instagramCookies.save(req.body?.cookies);
    res.json(await instagramCookies.status());
  });

  router.delete('/instagram/session', async (req, res) => {
    await instagramCookies.clear();
    res.status(204).end();
  });

  return router;
}
