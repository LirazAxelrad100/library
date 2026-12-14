// Local development server. Node only, no dependencies.
//
// Vercel serves the static files and runs api/ as functions. This does the same
// two jobs on one port so the app can be worked on without deploying, and so the
// extractor can be tried against real pages from here.
//
//   npm run dev        → http://127.0.0.1:4242
//
// Binds to 127.0.0.1, never 0.0.0.0: this is a development server and has no
// business being reachable from the network.

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 4242;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** Minimal stand-in for Vercel's res helpers, so api/ code needs no changes. */
function decorate(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (value) => {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(value));
    return res;
  };
  return res;
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return {}; }
}

const server = http.createServer(async (req, res) => {
  decorate(res);
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, '');
    let handler;
    try {
      // Re-required each time so an edit to api/ takes effect without a restart.
      const file = path.join(ROOT, 'api', `${name}.js`);
      for (const key of Object.keys(require.cache)) {
        if (key.startsWith(path.join(ROOT, 'api')) || key.startsWith(path.join(ROOT, 'lib'))) {
          delete require.cache[key];
        }
      }
      handler = require(file);
    } catch {
      res.status(404).json({ error: `No such endpoint: ${name}` });
      return;
    }
    req.body = await readJsonBody(req);
    try {
      await handler(req, res);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.status(500).json({ error: err.message });
    }
    return;
  }

  // Static files. The path is resolved and then checked to be inside the project
  // so that a request for /../../etc/passwd cannot escape.
  const wanted = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const file = path.resolve(ROOT, `.${wanted}`);
  if (!file.startsWith(ROOT)) { res.status(403).end('No'); return; }

  try {
    const body = await fs.readFile(file);
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('cache-control', 'no-store');
    res.status(200).end(body);
  } catch {
    res.status(404).end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Library running at http://127.0.0.1:${PORT}`);
});
