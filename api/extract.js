// Vercel serverless function: a URL in, a readable snapshot out.
//
// The browser cannot do this itself — fetching another site's page from a web
// page is blocked by CORS, which is the browser protecting me, not a bug to work
// around. So the fetch happens server-side, here.
//
// Nothing is stored by this function. It reads a page, extracts it, and hands the
// result back to the browser, which is what writes it to Supabase. Keeping the
// write in the browser means row level security still decides what may be saved,
// and this function never needs a secret key.

const { parse, find, textOf } = require('../lib/html.js');
const readable = require('../lib/readable.js');
const { toMarkdown } = require('../lib/markdown.js');
const dns = require('node:dns').promises;
const net = require('node:net');
const https = require('node:https');
const http = require('node:http');
const zlib = require('node:zlib');

// Same public values as config.js (the publishable key is not a secret).
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('../lib/supabase.js');

const MAX_BYTES = 5 * 1024 * 1024;   // a page bigger than this is not an article
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20000;

// Pretend to be a browser. Plenty of sites serve a stub to anything that does
// not, and a stub makes a useless snapshot.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function signedIn(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return false;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: auth },
  });
  return r.ok;
}

// --- do not let this function be used to probe the inside of the network -----
// Without this check, anyone who found the address could ask it to fetch
// http://localhost/... or a cloud metadata endpoint and read the answer back.
// Every redirect hop is checked too, because a public URL can redirect inward.

function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127
      || (a === 169 && b === 254)                 // link-local / metadata
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127)       // carrier-grade NAT
      || a >= 224;                                 // multicast and reserved
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (/^f[cd]/.test(low)) return true;          // unique local
    if (low.startsWith('fe80')) return true;      // link-local
    if (low.startsWith('::ffff:')) return isPrivateAddress(low.slice(7));
  }
  return false;
}

async function assertPublic(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https addresses can be saved');
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error('That address is on a private network');
    return;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new Error('That address is on a private network');
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('That address could not be found');
  }
  if (!records.length || records.some((r) => isPrivateAddress(r.address))) {
    throw new Error('That address is on a private network');
  }
}

/** Turn an opaque network failure into a sentence worth reading. */
function describeNetworkError(err, url) {
  const site = (() => { try { return new URL(url).hostname; } catch { return 'that site'; } })();
  const code = err?.cause?.code || err?.code || '';
  const detail = err?.cause?.message || err?.message || '';

  if (err?.name === 'AbortError' || code === 'UND_ERR_CONNECT_TIMEOUT' || /timeout/i.test(detail)) {
    return `${site} took too long to answer.`;
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `${site} could not be found \u2014 check the address.`;
  }
  if (code === 'ECONNREFUSED') return `${site} refused the connection.`;
  if (code === 'ECONNRESET' || /socket hang up/i.test(detail)) {
    return `${site} closed the connection. Sites often do that to anything that `
      + 'is not a person in a browser.';
  }
  if (/certificate|CERT_|self.signed|SSL|TLS/i.test(`${code} ${detail}`)) {
    return `${site} has a security certificate this cannot verify.`;
  }
  // Anything left: say what happened and include the real cause, so the next
  // person to see this has something to search for.
  return `${site} could not be reached${detail ? ` (${detail})` : ''}.`;
}

/** Is this the one failure the lower-level client can rescue? */
function needsRawFallback(err) {
  const code = err?.cause?.code || err?.code || '';
  const detail = `${code} ${err?.cause?.message || err?.message || ''}`;
  return code === 'UND_ERR_HEADERS_OVERFLOW' || /headers overflow/i.test(detail);
}

/**
 * One request, the long way round: Node's own HTTP client instead of fetch.
 *
 * This exists for one reason. Some sites answer with enormous response headers —
 * Yahoo Finance sends a wall of Set-Cookie — and Node's fetch caps headers at
 * 16 KB with no way to raise it, so the connection dies before the page arrives
 * and reports only "Headers Overflow Error". The lower-level client takes
 * `maxHeaderSize` per request, so it can simply be told to accept more.
 *
 * The cost of dropping down a level is that compression is no longer automatic,
 * hence the zlib handling below. That is the whole reason this is a fallback and
 * not the default.
 */
function rawRequest(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const client = parsed.protocol === 'http:' ? http : https;
    const request = client.request(url, {
      method: 'GET',
      maxHeaderSize: 256 * 1024,
      timeout: TIMEOUT_MS,
      headers: {
        'user-agent': UA,
        accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
        'accept-language': 'en,he;q=0.9',
        'accept-encoding': 'gzip, deflate, br',
      },
    }, (res) => {
      const encoding = (res.headers['content-encoding'] || '').toLowerCase();
      let stream = res;
      if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
      else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
      else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());

      const chunks = [];
      let size = 0;
      stream.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          request.destroy();
          reject(new Error('That page is too big to snapshot'));
          return;
        }
        chunks.push(chunk);
      });
      stream.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        buffer: Buffer.concat(chunks),
      }));
      stream.on('error', reject);
    });

    request.on('timeout', () => {
      request.destroy(new Error(`${parsed.hostname} took too long to answer.`));
    });
    request.on('error', reject);
    request.end();
  });
}

/** One hop, however it has to be done. Returns a shape both paths share. */
async function getOnce(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'user-agent': UA,
        accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
        'accept-language': 'en,he;q=0.9',
      },
    });
    return {
      status: res.status,
      header: (name) => res.headers.get(name),
      buffer: Buffer.from(await res.arrayBuffer()),
    };
  } catch (err) {
    if (needsRawFallback(err)) {
      const raw = await rawRequest(url);
      return {
        status: raw.status,
        header: (name) => raw.headers[name.toLowerCase()],
        buffer: raw.buffer,
      };
    }
    // Node's fetch reports almost every network problem as the single word
    // "fetch failed", which tells nobody anything. The useful detail is one
    // level down, in err.cause. Turn it into something a person can act on.
    throw new Error(describeNetworkError(err, url));
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPage(startUrl) {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublic(url);
    const res = await getOnce(url);

    if (res.status >= 300 && res.status < 400) {
      const next = res.header('location');
      if (!next) throw new Error(`The page redirected to nowhere (${res.status})`);
      url = new URL(next, url).href;
      continue;
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`The site answered ${res.status}`);
    }

    const type = (res.header('content-type') || '').toLowerCase();
    if (res.buffer.length > MAX_BYTES) throw new Error('That page is too big to snapshot');
    return { url, type, buffer: res.buffer };
  }
  throw new Error('That page redirected too many times');
}

/** Decode using the charset the page declares, falling back to UTF-8. */
function decodeBody(buffer, contentType) {
  let charset = /charset=([\w-]+)/i.exec(contentType)?.[1];
  if (!charset) {
    const head = buffer.subarray(0, 2048).toString('latin1');
    charset = /charset=["']?([\w-]+)/i.exec(head)?.[1];
  }
  const name = (charset || 'utf-8').toLowerCase();
  try {
    return new TextDecoder(name === 'utf8' ? 'utf-8' : name, { fatal: false }).decode(buffer);
  } catch {
    return buffer.toString('utf8');
  }
}

/** A page saved as a fragment has no <title>; its first heading is the next best. */
function headingTitle(content) {
  const heading = find(content, (e) => ['h1', 'h2', 'h3'].includes(e.tag));
  const text = textOf(heading || { text: '' }).replace(/\s+/g, ' ').trim();
  return text.length > 2 && text.length < 200 ? text : '';
}

/** Last resort: name it after how it starts, the way a person would. */
function firstWords(markdown) {
  const line = markdown
    .split('\n')
    // Drop images and bare links before measuring. A post that opens with a
    // picture was getting named after the picture's URL, which is no title.
    .map((l) => l
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^[#>\-*\s]+/, '')
      .trim())
    .find((l) => l.length > 20 && /\p{L}/u.test(l) && !/^https?:\/\//i.test(l));
  if (!line) return '';
  const words = line.replace(/[*_`[\]()]/g, '').split(/\s+/).slice(0, 9).join(' ');
  return words.length > 2 ? `${words}\u2026` : '';
}

/* Pictures, kept, with their addresses out of the way.
 *
 * A clipped post arrived full of lines like
 * `![](https://lirazaxelrad.com/assets/posts/what-else/03.webp)` — sixty
 * characters of address for every picture, in the middle of text she is meant
 * to read and write into. Her words: *"this is making the experience
 * unpleasant... show the visuals even in lesser quality or some other idea."*
 *
 * The idea is markdown's own: a reference. The text keeps `![alt][1]`, the
 * addresses are collected at the foot of the item, and the reading page puts
 * the picture back. Nothing is lost, nothing is uploaded, and the body is still
 * a single piece of standard markdown — which matters, because the one thing
 * this product still cannot do is export, and the day it can, this has to be
 * readable anywhere.
 */
function withImageRefs(markdown) {
  const urls = [];
  const body = String(markdown || '').replace(
    /!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g,
    (whole, alt, src) => {
      let at = urls.indexOf(src);
      if (at < 0) { urls.push(src); at = urls.length - 1; }
      return `![${alt}][${at + 1}]`;
    },
  );
  if (!urls.length) return body;
  return `${body.trimEnd()}\n\n${urls.map((u, i) => `[${i + 1}]: ${u}`).join('\n')}\n`;
}

// "Name (@handle)" is a profile, not a title.
const PROFILE_TITLE = /\(@[^)\s]+\)\s*$/;

function extract(html, url) {
  const tree = parse(html);

  const names = readable.siteNames(tree, url);
  const note = readable.noteOnPage(tree, url);   // only on a Substack note's own page
  // The site is not a person. Substack's note pages list "Substack" as an
  // author beside the writer, and "John Cutler, Substack" is not who wrote it.
  const author = (note && note.author) || readable.getAuthors(tree)
    .filter((name) => !names.some((site) => site.toLowerCase() === name.toLowerCase()))
    .join(', ');
  let title = readable.getTitle(tree, url);
  // A short post has no title of its own, so the page lends it the writer's
  // profile line — "John Cutler (@cutlefish)". Saved under that name an item
  // says who, never what, and her question was exactly that: *"i am not sure
  // what is saved."* Dropping it falls through to the first words below, which
  // is what a note is about.
  if (note || PROFILE_TITLE.test(title) || (author && title.toLowerCase() === author.toLowerCase())) {
    title = '';
  }
  const description = readable.metaContent(tree, 'og:description', 'description', 'twitter:description');
  // Read before cleaning: the JSON-LD this looks at lives in <script> tags,
  // which clean removes.
  const fromHead = readable.getPublished(tree);

  // Clean first, then choose. See findContent's note on why that order matters.
  if (!note) readable.clean(tree);
  const content = note ? note.content : readable.findContent(tree);
  readable.dropRepeatedHeading(content, title);
  // Only then the fallback, and only inside the article: a <time> elsewhere on
  // the page belongs to something else. See publishedInContent.
  const published = fromHead || readable.publishedInContent(content);
  const markdown = withImageRefs(toMarkdown(content, url));

  return {
    kind: 'article',
    title: title || headingTitle(content) || firstWords(markdown) || url,
    author: author || null,
    source_date: /^\d{4}-\d{2}-\d{2}$/.test(published) ? published : null,
    description,
    body: markdown,
    words: markdown.split(/\s+/).filter(Boolean).length,
    // Found by its own number, so a short one is short, not missing.
    exact: Boolean(note),
  };
}

// Some sites send a shell and build the page in the browser, so what arrives
// here is a holding message rather than the article. SuttaCentral does exactly
// this — it answered with "It looks like you're using an unsupported browser",
// which is 39 words of real text and so passes any word count. Saying plainly
// what happened is better than saving the holding message as if it were the page.
const SHELL_SIGNS = [
  'unsupported browser', 'enable javascript', 'javascript is required',
  'javascript to run', 'please enable js', 'turn on javascript',
  'checking your browser', 'verify you are human', 'are you a robot',
];

function troubleWith(out) {
  const opening = `${out.title} ${out.body}`.toLowerCase().slice(0, 1500);
  if (SHELL_SIGNS.some((sign) => opening.includes(sign))) {
    return 'This site builds its pages in the browser, so only a holding message '
      + 'could be read. Saving it from the browser extension will capture the real '
      + 'page once that is connected.';
  }
  if (out.words < 25 && !out.exact) {
    return 'Very little text was found \u2014 the page may need a sign-in, or may be '
      + 'built by JavaScript.';
  }
  return '';
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Use POST' });
    return;
  }
  if (!(await signedIn(req))) {
    res.status(401).json({ error: 'Sign in first' });
    return;
  }

  let url = '';
  let given = '';
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    url = String(body.url || '').trim();
    given = String(body.html || '');
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    new URL(url);
  } catch {
    res.status(400).json({ error: 'That does not look like a web address' });
    return;
  }

  /* The page as a browser already has it — the clipper's path, and the reason
   * the clipper is worth building at all. Fetching is not the same as seeing:
   * a members-only post, anything behind a sign-in, and her own blog (which
   * answers every automated request with a security challenge) can be read in
   * her browser and nowhere else.
   *
   * The cleaning still happens here, with the same rules and the same tests, so
   * a clipped page and a fetched page cannot drift apart. That is the whole
   * reason this is a branch in the existing endpoint rather than a second one.
   */
  if (given) {
    if (given.length > MAX_BYTES) {
      res.status(413).json({ error: 'That page is too big to save' });
      return;
    }
    const out = extract(given, url);
    out.source_url = url;
    out.note = troubleWith(out) || undefined;
    res.status(200).json(out);
    return;
  }

  try {
    const page = await fetchPage(url);

    // A PDF reached by URL is saved as a PDF, not mangled into an article.
    // Reading the text out of it is phase 3's job, when PDFs get a reader.
    if (page.type.includes('application/pdf')) {
      const name = decodeURIComponent(new URL(page.url).pathname.split('/').pop() || '');
      res.status(200).json({
        kind: 'pdf',
        title: name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim() || page.url,
        author: null,
        source_date: null,
        description: '',
        body: '',
        words: 0,
        source_url: page.url,
        note: 'Saved as a PDF. Its text is not searchable yet.',
      });
      return;
    }

    if (page.type.includes('text/plain')) {
      const text = decodeBody(page.buffer, page.type);
      res.status(200).json({
        kind: 'note',
        title: new URL(page.url).pathname.split('/').pop() || page.url,
        author: null, source_date: null, description: '',
        body: text.slice(0, 200000),
        words: text.split(/\s+/).filter(Boolean).length,
        source_url: page.url,
      });
      return;
    }

    if (!page.type.includes('html') && !page.type.includes('xml') && page.type) {
      res.status(415).json({ error: `That address is a ${page.type.split(';')[0]}, not a page. Save the file instead.` });
      return;
    }

    const html = decodeBody(page.buffer, page.type);
    const out = extract(html, page.url);
    out.source_url = page.url;
    out.note = troubleWith(out) || undefined;
    res.status(200).json(out);
  } catch (err) {
    // Logged in full so the dev server's output has the real cause, not just the
    // sentence shown to the person.
    console.error(`[extract] ${url} ->`, err?.message, err?.cause || '');
    res.status(502).json({ error: err.message || 'That page could not be read' });
  }
};

module.exports.extract = extract;
module.exports.withImageRefs = withImageRefs;
module.exports.isPrivateAddress = isPrivateAddress;
module.exports.troubleWith = troubleWith;
module.exports.needsRawFallback = needsRawFallback;
module.exports.describeNetworkError = describeNetworkError;
