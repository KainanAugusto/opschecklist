import { createServer } from 'node:http';
import { DemoLedger, validateBatch } from './ledger.mjs';

const ledger = new DemoLedger(process.env.DATABASE_PATH ?? '/data/opschecklist.sqlite');
const allowedOrigin = process.env.APP_ORIGIN ?? 'https://kainan.site';
const json = (response, code, body) => {
  response.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(body));
};
const server = createServer(async (request, response) => {
  if (request.url === '/health' && request.method === 'GET') return json(response, 200, { status: 'ok' });
  if (request.url !== '/sync' || request.method !== 'POST') return json(response, 404, { error: 'not_found' });
  if (request.headers.origin && request.headers.origin !== allowedOrigin) return json(response, 403, { error: 'origin' });
  const capability = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization ?? '')?.[1];
  if (!capability) return json(response, 401, { error: 'session' });
  if (!request.headers['content-type']?.startsWith('application/json')) return json(response, 415, { error: 'content_type' });
  let body = '';
  try {
    for await (const chunk of request) {
      body += chunk.toString();
      if (Buffer.byteLength(body) > 32768) return json(response, 413, { error: 'body_limit' });
    }
    const mutations = validateBatch(JSON.parse(body));
    return json(response, 200, ledger.sync(capability, mutations));
  } catch (error) {
    const code = error.message === 'capacity' ? 503 : error.message?.startsWith('invalid_') || error instanceof SyntaxError ? 400 : 500;
    return json(response, code, { error: code === 500 ? 'save_failed' : code === 503 ? 'capacity' : 'invalid_batch' });
  }
});
server.requestTimeout = 10000;
server.headersTimeout = 5000;
server.maxConnections = 32;
const cleanup = setInterval(() => ledger.cleanup(), 3600000);
cleanup.unref();
server.listen(Number(process.env.PORT ?? 3011), '0.0.0.0');
process.on('SIGTERM', () => server.close(() => { ledger.close(); process.exit(0); }));
