// Find the article in a page, and the facts about it.
//
// The selector lists and the junk pattern below are lifted from the Wiki
// Clipper's extract.js, where they were tuned against real pages over months
// (Substack, SuttaCentral, Access to Insight, LinkedIn). That tuning is the
// valuable part and is kept verbatim. What is rewritten is only the machinery
// around it, because this runs in Node with no DOM.

const { walk, textOf, find, findAll, remove } = require('./html.js');

// Tags that are never article content.
const JUNK_TAGS = new Set([
  'script', 'style', 'noscript', 'template', 'iframe', 'object', 'embed',
  'nav', 'header', 'footer', 'aside', 'form', 'button', 'svg', 'canvas',
  'select', 'label', 'dialog',
]);

const JUNK_ROLES = new Set([
  'navigation', 'banner', 'complementary', 'contentinfo', 'search', 'dialog', 'alert',
]);

// Class/id fragments that usually mark page furniture rather than content.
// Verbatim from the clipper.
const JUNK_PATTERN = /(^|[-_ ])(share|social|comment|related|recommend|newsletter|subscribe|paywall|promo|advert|ads?|sponsor|sidebar|breadcrumb|pagination|cookie|consent|banner|popup|modal|toolbar|menu|nav|footer|header|byline-actions|post-ufi|like-button|tooltip)([-_ ]|$)/i;

// Containers that are very often the real article, best guess first. Verbatim.
const CONTENT_SELECTORS = [
  'article .available-content',   // Substack
  '.available-content',
  'article [itemprop="articleBody"]',
  '[itemprop="articleBody"]',
  'article .post-content',
  '.post-content',
  '.entry-content',
  '.article-body',
  '.article__body',
  '.story-body',
  '.markup',
  'main article',
  '[role="main"] article',
  'article',
  'main',
  '[role="main"]',
  '#content',
];

// --- a very small selector matcher ----------------------------------------
// Enough for the lists above: tag, .class, #id, [attr="value"], and descendant
// chains of those. Not a CSS engine, and does not need to be.

function parseSimple(part) {
  const test = { tag: null, classes: [], id: null, attrs: [] };
  const re = /([a-z][a-z0-9-]*)|\.([^.#\[\s]+)|#([^.#\[\s]+)|\[([^\]=]+)(?:=["']?([^\]"']*)["']?)?\]/gi;
  let m;
  while ((m = re.exec(part))) {
    if (m[1]) test.tag = m[1].toLowerCase();
    else if (m[2]) test.classes.push(m[2].toLowerCase());
    else if (m[3]) test.id = m[3];
    else if (m[4]) test.attrs.push([m[4].toLowerCase(), m[5] ?? null]);
  }
  return test;
}

function classesOf(el) {
  return (el.attrs?.class || '').toLowerCase().split(/\s+/).filter(Boolean);
}

function matchesSimple(el, test) {
  if (test.tag && el.tag !== test.tag) return false;
  if (test.id && el.attrs?.id !== test.id) return false;
  if (test.classes.length) {
    const have = classesOf(el);
    if (!test.classes.every((c) => have.includes(c))) return false;
  }
  for (const [name, value] of test.attrs) {
    const actual = el.attrs?.[name];
    if (actual === undefined) return false;
    if (value !== null && actual !== value) return false;
  }
  return true;
}

/** Does `el` match a (possibly descendant) selector like 'article .post-content'? */
function matches(el, selector) {
  const parts = selector.trim().split(/\s+(?![^\[]*\])/).map(parseSimple);
  const last = parts.pop();
  if (!matchesSimple(el, last)) return false;
  let node = el.parent;
  let remaining = parts.slice().reverse();
  while (remaining.length && node) {
    if (matchesSimple(node, remaining[0])) remaining.shift();
    node = node.parent;
  }
  return remaining.length === 0;
}

// --- cleaning ---------------------------------------------------------------

function isJunk(el) {
  if (JUNK_TAGS.has(el.tag)) return true;
  const attrs = el.attrs || {};
  if (attrs.hidden !== undefined) return true;
  if (attrs['aria-hidden'] === 'true') return true;
  if (attrs.role && JUNK_ROLES.has(attrs.role.toLowerCase())) return true;
  const label = `${attrs.class || ''} ${attrs.id || ''}`.trim();
  if (label && JUNK_PATTERN.test(label)) return true;
  return false;
}

/** Strip page furniture from a subtree, in place. */
function clean(root) {
  // Collect first: removing while walking skips siblings.
  const doomed = findAll(root, isJunk);
  for (const el of doomed) remove(el);
  // Empty wrappers left behind add noise to the markdown.
  for (const el of findAll(root, (e) => ['div', 'span', 'section', 'p'].includes(e.tag))) {
    if (!el.children.length && !textOf(el).trim()) remove(el);
  }
  return root;
}

// --- finding the article ----------------------------------------------------

function linkDensity(el) {
  const total = textOf(el).length;
  if (!total) return 1;
  let linked = 0;
  for (const a of findAll(el, (e) => e.tag === 'a')) linked += textOf(a).length;
  return linked / total;
}

/** How much this element looks like prose: paragraph text, minus link-heaviness. */
function score(el) {
  let points = 0;
  for (const p of findAll(el, (e) => e.tag === 'p' || e.tag === 'blockquote')) {
    const length = textOf(p).trim().length;
    if (length >= 40) points += length;
  }
  if (!points) return 0;
  return points * (1 - Math.min(linkDensity(el), 0.9));
}

/**
 * The element most likely to be the article body.
 *
 * Call `clean` on the tree before this, not after. Scoring an uncleaned tree
 * lets navigation and related-posts lists compete with the article, and on a
 * page whose article has no wrapper of its own they win.
 */
function findContent(root) {
  for (const selector of CONTENT_SELECTORS) {
    const el = find(root, (e) => matches(e, selector));
    if (el && textOf(el).trim().length > 200) return el;
  }

  // Nothing recognisable by name, so score instead.
  //
  // The root and the body are candidates too, not just containers. A page saved
  // as a fragment — a Substack export, an email, anything copied out of a CMS —
  // has its paragraphs sitting at the top level inside no wrapper at all, and a
  // scorer that only looks at div/section/article cannot see them. That was a
  // real failure: two real posts came back with zero words because the only
  // div on the page was a subscribe widget, so the widget won by default.
  const candidates = [root];
  for (const el of walk(root)) {
    if (['div', 'section', 'td', 'article', 'main', 'body'].includes(el.tag)) candidates.push(el);
  }

  const depthOf = (el) => { let d = 0; for (let n = el.parent; n; n = n.parent) d += 1; return d; };
  const scored = candidates
    .map((el) => ({ el, points: score(el), size: textOf(el).trim().length, depth: depthOf(el) }))
    .filter((c) => c.points > 0);
  if (!scored.length) return find(root, (e) => e.tag === 'body') || root;

  const top = Math.max(...scored.map((c) => c.points));

  // Several nested elements usually score alike, because the inner one holds the
  // prose and the outer ones merely contain it. Prefer the tightest wrapper that
  // still carries essentially all of the prose — that trims the page furniture
  // without risking a cut into the article.
  // Smallest first; when a parent and child hold exactly the same text, which is
  // the common case for a single wrapper div, the deeper one is the real one.
  return scored
    .filter((c) => c.points >= top * 0.95)
    .sort((a, b) => (a.size - b.size) || (b.depth - a.depth))[0].el;
}

// --- the facts about the page ----------------------------------------------

function metaContent(root, ...names) {
  for (const name of names) {
    const el = find(root, (e) => e.tag === 'meta'
      && ((e.attrs.property || '').toLowerCase() === name
        || (e.attrs.name || '').toLowerCase() === name));
    const value = el?.attrs?.content?.trim();
    if (value) return value;
  }
  return '';
}

function jsonLd(root) {
  const out = [];
  for (const el of findAll(root, (e) => e.tag === 'script'
    && (e.attrs.type || '').toLowerCase() === 'application/ld+json')) {
    try {
      const parsed = JSON.parse(textOf(el));
      out.push(...(Array.isArray(parsed) ? parsed : [parsed]));
      for (const entry of out.slice()) {
        if (entry && Array.isArray(entry['@graph'])) out.push(...entry['@graph']);
      }
    } catch { /* a broken blob is not worth failing the whole clip over */ }
  }
  return out;
}

/** Site names, so they can be trimmed off the end of a title. */
function siteNames(root, url) {
  const names = new Set();
  const add = (value) => { if (value && value.length > 1) names.add(value.trim()); };
  add(metaContent(root, 'og:site_name', 'application-name'));
  for (const entry of jsonLd(root)) {
    if (entry?.publisher?.name) add(entry.publisher.name);
    if (entry?.['@type'] === 'WebSite' && entry.name) add(entry.name);
  }
  try { add(new URL(url).hostname.replace(/^www\./, '')); } catch { /* bad url */ }
  return [...names];
}

/** "Article — Site Name" becomes "Article". From the clipper. */
function cleanTitle(title, names) {
  let out = (title || '').replace(/\s+/g, ' ').trim();
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const trimmed = out.replace(new RegExp(`\\s*[|\\u2014\\u2013\\-·:]\\s*${escaped}\\s*$`, 'i'), '');
    if (trimmed && trimmed.length > 3) out = trimmed.trim();
  }
  return out;
}

function looksLikeName(value) {
  if (!value || value.length > 80) return false;
  if (/https?:|@|\d{4}/.test(value)) return false;
  return /\p{L}/u.test(value);
}

function getAuthors(root) {
  const found = [];
  const push = (value) => {
    const name = (value || '').replace(/^\s*by\s+/i, '').trim();
    if (looksLikeName(name) && !found.includes(name)) found.push(name);
  };
  for (const entry of jsonLd(root)) {
    const author = entry?.author;
    if (!author) continue;
    for (const one of Array.isArray(author) ? author : [author]) {
      push(typeof one === 'string' ? one : one?.name);
    }
  }
  push(metaContent(root, 'author', 'article:author', 'og:article:author', 'citation_author'));
  for (const el of findAll(root, (e) => (e.attrs?.rel || '').toLowerCase() === 'author'
    || (e.attrs?.class || '').toLowerCase().split(/\s+/).includes('author'))) {
    push(textOf(el));
  }
  return found.slice(0, 4);
}

function getPublished(root) {
  for (const entry of jsonLd(root)) {
    const value = entry?.datePublished || entry?.dateCreated;
    if (typeof value === 'string' && value.length >= 8) return value.slice(0, 10);
  }
  const meta = metaContent(root,
    'article:published_time', 'og:article:published_time',
    'citation_publication_date', 'date', 'dc.date', 'pubdate');
  if (meta && meta.length >= 8) return meta.slice(0, 10);
  const time = find(root, (e) => e.tag === 'time' && e.attrs?.datetime);
  const dt = time?.attrs?.datetime;
  if (dt && dt.length >= 8) return dt.slice(0, 10);
  return '';
}

function getTitle(root, url) {
  const names = siteNames(root, url);
  // <title> before <h1>, and that order was corrected after a real miss: an
  // Access to Insight sutta has its name only in <title>, while the first <h1> on
  // the page belongs to the "Notes" section at the bottom. The document's own
  // title element is a far more reliable answer than whichever heading happens to
  // come first in the markup. <h1> still matters for a page saved as a fragment,
  // which has no <title> at all, so it stays as the next fallback.
  const candidates = [
    metaContent(root, 'og:title', 'twitter:title'),
    textOf(find(root, (e) => e.tag === 'title') || { text: '' }),
    textOf(find(root, (e) => e.tag === 'h1') || { text: '' }),
  ];
  for (const candidate of candidates) {
    const title = cleanTitle(candidate, names);
    if (title) return title;
  }
  return '';
}

module.exports = {
  clean, findContent, matches, getTitle, getAuthors, getPublished,
  metaContent, siteNames, cleanTitle, score, linkDensity,
  JUNK_PATTERN, CONTENT_SELECTORS,
};
