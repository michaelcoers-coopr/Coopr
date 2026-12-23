import { createServer } from 'node:http';
import { browserGrant } from '@coopr/engine';
import { extractAuthorized, handleExtractBuffer, type ExtractEnv } from '@coopr/engine/extract-http';

const port = Number(process.env.PORT || 8787);
const MAX_BYTES = 8 * 1024 * 1024;

const server = createServer(async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  const grant = browserGrant(req.headers.origin, 'POST', process.env.COOPR_BROWSER_ORIGINS,
    req.headers['access-control-request-method']?.toString(), req.headers['access-control-request-headers']?.toString());
  if (!grant) {
    res.writeHead(403, { vary: 'Origin' });
    res.end();
    return;
  }
  for (const [name, value] of Object.entries(grant)) res.setHeader(name, value);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const path = req.url?.split('?')[0];
  if (req.method !== 'POST' || path !== '/v1/extract') {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found.', imageRetained: false }));
    return;
  }
  if (!extractAuthorized(req.headers.authorization ?? null, { EXTRACT_TOKEN: process.env.EXTRACT_TOKEN })) {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Extraction is unavailable.', imageRetained: false }));
    return;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const piece = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += piece.length;
    if (size > MAX_BYTES) {
      res.writeHead(413, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'The upload is larger than 8 MB. It was not kept.', imageRetained: false }));
      req.destroy();
      return;
    }
    chunks.push(piece);
  }
  const body = Buffer.concat(chunks);
  const authorization = typeof req.headers.authorization === 'string' ? req.headers.authorization : null;
  const env: ExtractEnv = {
    EXTRACT_MODE: process.env.EXTRACT_MODE,
    EXTRACT_TOKEN: process.env.EXTRACT_TOKEN,
    COOPR_VISION_API_KEY: process.env.COOPR_VISION_API_KEY,
    COOPR_VISION_BASE_URL: process.env.COOPR_VISION_BASE_URL,
    COOPR_VISION_MODEL: process.env.COOPR_VISION_MODEL,
  };
  const result = await handleExtractBuffer(body, authorization, env);
  res.writeHead(result.status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(result.body));
});

server.listen(port, () => {
  const live = process.env.EXTRACT_MODE === 'live' && Boolean(process.env.COOPR_VISION_API_KEY);
  console.log(`COOPR extract listening on ${port}. Photos ${live ? 'live' : 'stub'}. Images are not written to disk.`);
});
