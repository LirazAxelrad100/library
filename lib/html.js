// A small HTML parser: markup in, tree out. No dependencies.
//
// Why this exists: the Wiki Clipper's extractor is 527 good lines, but it runs
// inside a page and calls `document` and `querySelectorAll`. A Vercel function
// has no DOM, so reusing it there would mean adding jsdom — a large dependency
// for one job, in a project whose rule is to have none. This parser is the
// smaller half of that trade: enough tree to find an article in, and nothing more.
//
// It is not a spec-compliant HTML5 parser and does not try to be. It handles the
// malformed markup real pages actually contain (unclosed <p>, stray </div>,
// attributes without quotes) and gives up gracefully rather than throwing.

const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

// Elements whose contents are text, not markup. Anything until the close tag.
const RAW = new Set(['script', 'style', 'textarea', 'title']);

// An open <p> is closed by the start of any of these. Same for list items and
// table cells. Without this, one unclosed <p> swallows the rest of the article.
const CLOSED_BY = {
  p: new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset',
    'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']),
  li: new Set(['li']),
  dt: new Set(['dt', 'dd']),
  dd: new Set(['dt', 'dd']),
  td: new Set(['td', 'th', 'tr']),
  th: new Set(['td', 'th', 'tr']),
  tr: new Set(['tr']),
  option: new Set(['option']),
};

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…', rsquo: '’',
  lsquo: '‘', ldquo: '“', rdquo: '”', middot: '·',
  laquo: '«', raquo: '»', deg: '°', eacute: 'é',
  shy: '', zwj: '‍', zwnj: '‌', rlm: '‏', lrm: '‎',
};

function decode(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]*);?/gi, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return whole;
      try { return String.fromCodePoint(code); } catch { return whole; }
    }
    const named = ENTITIES[body.toLowerCase()];
    return named === undefined ? whole : named;
  });
}

function parseAttrs(source) {
  const attrs = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(source))) {
    const name = m[1].toLowerCase();
    if (name === '/') continue;
    attrs[name] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

/**
 * Parse HTML into a tree.
 * Element: { tag, attrs, children, parent }
 * Text:    { text, parent }
 * @returns {object} the root element (tag: '#root')
 */
function parse(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null };
  let open = root;
  let i = 0;

  const addText = (raw) => {
    if (!raw) return;
    const text = decode(raw);
    if (!text.trim() && !text.includes(' ')) {
      // keep a single space so "<b>a</b> <b>b</b>" does not become "ab"
      if (!/[ \t\n\r]/.test(raw)) return;
      open.children.push({ text: ' ', parent: open });
      return;
    }
    open.children.push({ text, parent: open });
  };

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) { addText(html.slice(i)); break; }
    if (lt > i) addText(html.slice(i, lt));

    // Comment, CDATA, doctype — skipped whole.
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const end = html.indexOf('>', lt);
      i = end === -1 ? html.length : end + 1;
      continue;
    }

    const gt = html.indexOf('>', lt);
    if (gt === -1) { addText(html.slice(lt)); break; }
    const inner = html.slice(lt + 1, gt);

    // Closing tag
    if (inner[0] === '/') {
      const name = inner.slice(1).trim().toLowerCase();
      // Walk up to the nearest matching open element. A stray </div> with no
      // partner is ignored rather than unwinding the whole tree.
      let node = open;
      while (node && node !== root && node.tag !== name) node = node.parent;
      if (node && node !== root) open = node.parent;
      i = gt + 1;
      continue;
    }

    // Opening tag
    const space = inner.search(/[\s/]/);
    const name = (space === -1 ? inner : inner.slice(0, space)).toLowerCase();
    if (!name || !/^[a-z][a-z0-9:-]*$/.test(name)) { addText(html.slice(lt, gt + 1)); i = gt + 1; continue; }
    const attrs = space === -1 ? {} : parseAttrs(inner.slice(space));

    // Implied close: <p>one<p>two
    while (open !== root && CLOSED_BY[open.tag]?.has(name)) open = open.parent;

    const el = { tag: name, attrs, children: [], parent: open };
    open.children.push(el);

    if (VOID.has(name) || inner.endsWith('/')) { i = gt + 1; continue; }

    if (RAW.has(name)) {
      const close = html.toLowerCase().indexOf(`</${name}`, gt);
      const text = html.slice(gt + 1, close === -1 ? html.length : close);
      if (name === 'title' || name === 'textarea') el.children.push({ text: decode(text), parent: el });
      else el.children.push({ text, parent: el });
      i = close === -1 ? html.length : (html.indexOf('>', close) + 1 || html.length);
      continue;
    }

    open = el;
    i = gt + 1;
  }

  return root;
}

/** Depth-first walk over every element (not text node). */
function* walk(node) {
  for (const child of node.children || []) {
    if (child.tag) { yield child; yield* walk(child); }
  }
}

/** All text inside a node, entities already decoded. */
function textOf(node) {
  if (node.text !== undefined) return node.text;
  let out = '';
  for (const child of node.children || []) out += textOf(child);
  return out;
}

/** First element matching a predicate, in document order. */
function find(node, test) {
  for (const el of walk(node)) if (test(el)) return el;
  return null;
}

function findAll(node, test) {
  const out = [];
  for (const el of walk(node)) if (test(el)) out.push(el);
  return out;
}

/** Remove a node from its parent. */
function remove(node) {
  const siblings = node.parent?.children;
  if (!siblings) return;
  const at = siblings.indexOf(node);
  if (at !== -1) siblings.splice(at, 1);
}

module.exports = { parse, walk, textOf, find, findAll, remove, decode, VOID };
