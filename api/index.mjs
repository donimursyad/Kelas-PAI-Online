let cachedApp = null;

export default async function handler(req, res) {
  try {
    if (!cachedApp) {
      const mod = await import('../server.js');
      cachedApp = mod.getExpressAppSync();
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error('Vercel API handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          status: 'error',
          code: 'ERR_VERCEL_INIT',
          message:
            err instanceof Error
              ? `${err.name}: ${err.message}`
              : 'Gagal memuat server API.',
        })
      );
    }
  }
}
