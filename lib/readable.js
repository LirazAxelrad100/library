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
// From the clipper, with later additions.
//
// `notes` is the plural on purpose and **must stay plural**: it is Tumblr's
// list of likes and reblogs, which came through a saved poem as thirty lines of
// avatars. Singular `note` is a footnote — Access to Insight and dhammatalks.org
// both use it for real content — and matching that would cut the notes off the
// end of a sutta.
const JUNK_PATTERN = /(^|[-_ ])(share|social|comment|related|recommend|newsletter|subscribe|paywall|promo|advert|ads?|sponsor|sidebar|breadcrumb|pagination|cookie|consent|banner|popup|modal|toolbar|menu|nav|footer|header|byline-actions|post-ufi|like-button|tooltip|cart|basket|checkout|widget|skip-link|notes|reblog)(s)?([-_ ]|$)/i;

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

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

function isJunk(el) {
  // The page itself is never furniture. WordPress puts its whole plugin list in
  // the body's class attribute — `woocommerce-active`, `tribe-no-js` — and a
  // class test run against that removes the entire document.
  if (el.tag === 'body' || el.tag === 'html' || !el.tag) return false;

  /* A heading is structure, not furniture, and is never junk on the strength of
   * its own class. Substack puts `class="header-anchor-post"` on every
   * subheading in a post — it is the little anchor link beside it — and the
   * pattern matched `header-`, so all eleven of her subheadings were deleted
   * and the article came back as one wall of text. Found by her, 2026-12-16.
   *
   * Nothing is lost by this. A heading inside real furniture still goes, with
   * the furniture: the footer's `<h2>` is removed because the footer is. The
   * only thing kept that was not before is a stray heading whose list of
   * related posts is a *sibling* rather than its parent — one short line,
   * against the whole structure of every Substack post. */
  if (HEADINGS.has(el.tag)) return false;
  if (JUNK_TAGS.has(el.tag)) return true;
  const attrs = el.attrs || {};
  if (attrs.hidden !== undefined) return true;
  if (attrs['aria-hidden'] === 'true') return true;
  if (attrs.role && JUNK_ROLES.has(attrs.role.toLowerCase())) return true;
  const label = `${attrs.class || ''} ${attrs.id || ''}`.trim();
  if (label && JUNK_PATTERN.test(label)) return true;
  return false;
}

// A page of articles ends with a list of other articles — "related posts",
// "more items", an events widget, a sidebar of further reading. Each entry is a
// heading that is nothing but a link, plus a sentence of excerpt. The excerpt is
// real prose, so the scorer below counts it and happily chooses a container
// holding the article *and* the list. Found on buddhism-israel.org, where a
// saved talk came back with five other talks and their tag links stapled to the
// end of it.
const CARD_HEADINGS = ['h2', 'h3', 'h4', 'h5'];

/** Does this element look like one entry in a list of other posts? */
function isCard(el) {
  if (el.tag === 'article') return true;
  const heading = find(el, (e) => CARD_HEADINGS.includes(e.tag));
  if (!heading) return false;
  const link = find(heading, (e) => e.tag === 'a');
  if (!link) return false;
  // The whole heading is the link — a title you click, not a section of prose.
  return textOf(link).trim().length >= textOf(heading).trim().length - 2;
}

/**
 * How many cards sit directly inside `el`.
 *
 * Direct children only, on purpose. A list's entries are siblings, and asking
 * `isCard` about every descendant instead says yes to the wrapper around them
 * as well — its first heading is the first card's heading — which then hides
 * the five real cards inside one.
 */
function cardCount(el) {
  let found = 0;
  for (const child of el.children || []) {
    if (child.tag && isCard(child)) found += 1;
  }
  return found;
}

/** The prose in `el`: paragraph text long enough to be a sentence. */
function proseLength(el) {
  let total = 0;
  for (const p of findAll(el, (e) => e.tag === 'p' || e.tag === 'blockquote')) {
    const length = textOf(p).trim().length;
    if (length >= 40) total += length;
  }
  return total;
}

/**
 * The wrapper a card list really lives in.
 *
 * A list is usually boxed in two or three divs carrying nothing but a heading —
 * "Related posts", "פריטים נוספים". Removing only the innermost one leaves that
 * heading standing over nothing, so climb while the parent adds no prose and
 * barely any text of its own.
 */
function listWrapper(el) {
  let out = el;
  while (out.parent && out.parent.tag && out.parent.tag !== 'body') {
    const parent = out.parent;
    if (proseLength(parent) !== proseLength(out)) break;
    if (textOf(parent).trim().length - textOf(out).trim().length > 80) break;
    out = parent;
  }
  return out;
}

/**
 * Remove lists of other posts.
 *
 * Two things have to be true, because either alone is wrong: three or more
 * cards side by side (one or two can be the article's own sections), and the
 * list holding less than half the page's prose. That second one is the guard
 * that stops this emptying an index or archive page, where the list of links
 * *is* the content.
 *
 * Link density is deliberately not used. These cards carry a sentence of
 * excerpt each, which drowns the links out — the related-items block on
 * buddhism-israel.org measures 0.10, as link-light as the article itself.
 */
function removeCardLists(root) {
  const pageProse = proseLength(root);
  const doomed = [];
  for (const el of walk(root)) {
    if (!el.tag || el.tag === 'body') continue;
    if (cardCount(el) < 3) continue;
    if (pageProse && proseLength(el) > pageProse * 0.5) continue;
    const target = listWrapper(el);
    if (target.tag === 'body' || target === root) continue;
    if (!doomed.some((d) => d === target || contains(d, target))) doomed.push(target);
  }
  for (const el of doomed) remove(el);
  return doomed.length;
}

function contains(ancestor, el) {
  for (let p = el.parent; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

/**
 * Does this element wrap the page's article?
 *
 * A container is named after what it is *for*, and some of those names read as
 * furniture. Twice now the junk pattern has deleted a whole post:
 *
 * - dhammatalks.org wraps every sutta in `<div class="container-with-sidebar">`
 *   — matched on "sidebar";
 * - Substack wraps every post in `<article class="typography newsletter-post
 *   post">` — matched on "newsletter". Found 2026-12-16, on her first real
 *   capture: the title, the writer and the link all arrived and the article
 *   itself was two stray headings. 97,402 characters of text went into
 *   `clean()` and 98 came out.
 *
 * `<main>` answers this outright, and used to be the whole test — but Substack
 * has no `<main>` at all, so it could not help. The second test is the one that
 * does: an element holding a container this file already recognises as an
 * article body (`CONTENT_SELECTORS`, whose first entry is Substack's own
 * `article .available-content`) is not furniture, whatever it is called.
 *
 * The size check is both a speed guard and a safety one. A real newsletter box
 * is small, so it never reaches the selector scan and never gets spared.
 */
function holdsArticle(el) {
  if (find(el, (e) => e.tag === 'main' || (e.attrs?.role || '').toLowerCase() === 'main')) {
    return true;
  }
  if (textOf(el).trim().length < 400) return false;
  return CONTENT_SELECTORS.some((selector) => find(el, (e) => matches(e, selector)));
}

/** Strip page furniture from a subtree, in place. */
/* The author's name, their picture and the date, in a block of their own.
 *
 * All three are already read into fields before this runs — `getAuthors`,
 * `getPublished` — so what is left in the text is a picture with no caption, a
 * link with no sentence, and a date. Her words, looking at the top of her own
 * post after clipping it: *"multiple links and no text"*.
 *
 * A name is not evidence, which is the rule this project keeps relearning, so
 * this is gated twice: never something holding the article, and never anything
 * longer than a byline can be. A block of real prose that happens to be called
 * `post-meta` is kept.
 */
const BYLINE_PATTERN = /(^|[-_ ])(byline|author-info|author-meta|post-meta|entry-meta|article-meta)(s)?([-_ ]|$)/i;
const BYLINE_WORDS = 25;

function removeBylines(root) {
  const labelled = findAll(root, (el) => {
    const attrs = el.attrs || {};
    const label = `${attrs.class || ''} ${attrs.id || ''}`.trim();
    return Boolean(label) && BYLINE_PATTERN.test(label);
  });
  for (const el of labelled) {
    if (holdsArticle(el)) continue;
    if (textOf(el).trim().split(/\s+/).filter(Boolean).length > BYLINE_WORDS) continue;
    remove(el);
  }
  return root;
}

/* A picture wrapped in a link to itself.
 *
 * Substack wraps every image in an <a> pointing at the same picture, which is
 * a lightbox on their site and nothing at all in a saved copy. In markdown it
 * becomes `[![][1]](https://substackcdn.com/image/fetch/$s_!MmXQ!,f_auto,...)`
 * — the reference trick shortens the picture and the link address stays,
 * three lines of machinery sitting in the middle of what she is reading. Her
 * words for it: *"this is making the experience unpleasant."*
 *
 * So a link with no words of its own, wrapped around a picture, is unwrapped:
 * the picture stays, the link goes. A link with text keeps its address,
 * because then the address is the point.
 */
function unwrapImageLinks(root) {
  const links = findAll(root, (el) => el.tag === 'a');
  for (const link of links) {
    if (textOf(link).trim()) continue;
    if (!find(link, (el) => el.tag === 'img')) continue;
    const siblings = link.parent?.children;
    if (!siblings) continue;
    const at = siblings.indexOf(link);
    if (at < 0) continue;
    for (const child of link.children) child.parent = link.parent;
    siblings.splice(at, 1, ...link.children);
  }
  return root;
}

/* The title, printed twice.
 *
 * A post page puts its title in <h1> and the library puts it in a field of its
 * own, so the saved text opened with the title again — as markdown, which is
 * where her *"what is that tag and where is it coming from?"* came from: the
 * `#` of `# מה עוד?`. She was reading a heading as a hashtag, and she had no
 * reason not to.
 *
 * Only the first heading, only when the page's title already contains it, and
 * only when nothing but whitespace precedes it in the article. A heading that
 * happens to repeat the title in the middle of a piece is the writer's doing.
 */
function dropRepeatedHeading(root, title) {
  const want = String(title || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!root || want.length < 4) return root;

  const heading = findAll(root, (el) => HEADINGS.has(el.tag))[0];
  if (!heading) return root;

  const text = textOf(heading).replace(/\s+/g, ' ').trim();
  if (text.length < 4 || !want.includes(text.toLowerCase())) return root;

  // Anything with words before it means this is not the page's own title line.
  const earlier = [];
  (function walk(node) {
    for (const child of node.children || []) {
      if (child === heading) return true;
      if (child.tag) { if (walk(child)) return true; }
      else if (String(child.text || '').trim()) earlier.push(child);
    }
    return false;
  })(root);
  if (earlier.length) return root;

  remove(heading);
  return root;
}

function clean(root) {
  // Collect first: removing while walking skips siblings.
  const doomed = findAll(root, (el) => isJunk(el) && !holdsArticle(el));
  for (const el of doomed) remove(el);
  removeCardLists(root);
  removeBylines(root);
  unwrapImageLinks(root);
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
/* The named element is a hint, and has to earn it.
 *
 * `CONTENT_SELECTORS` names the containers that usually hold an article, and
 * for years the first one found won outright, as long as it carried 200
 * characters. Equator broke that in the plainest possible way: their cookie
 * notice is marked up as `<article>` and their essay sits in a `<section>`, so
 * `article` matched the banner, the banner cleared 200 characters, and 5,000
 * words of Arundhati Roy were thrown away for 32 words about cookies.
 *
 * So a named element is now measured against the best the page has to offer.
 * It has to hold at least a third as much prose as the richest container
 * anywhere on the page, which a banner never does and a real article always
 * does — the wrapper above it scores a little higher, never three times so.
 * This is the same rule the junk pattern already follows: **a name is only
 * ever a hint about a container.**
 *
 * Every match is considered, not only the first in the document, and the
 * richest of them wins. A page with a tiny `<article>` before the real one no
 * longer hangs on which came first.
 */
const NAMED_SHARE = 1 / 3;

function scoreCandidates(root) {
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
  return candidates
    .map((el) => ({ el, points: score(el), size: textOf(el).trim().length, depth: depthOf(el) }))
    .filter((c) => c.points > 0);
}

function findContent(root) {
  const scored = scoreCandidates(root);
  const top = scored.length ? Math.max(...scored.map((c) => c.points)) : 0;

  for (const selector of CONTENT_SELECTORS) {
    const named = findAll(root, (e) => matches(e, selector))
      .map((el) => ({ el, points: score(el), size: textOf(el).trim().length }))
      .filter((c) => c.size > 200 && (!top || c.points >= top * NAMED_SHARE))
      .sort((a, b) => b.points - a.points);
    if (named.length) return named[0].el;
  }

  // Nothing recognisable by name, so score instead.
  if (!scored.length) return find(root, (e) => e.tag === 'body') || root;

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


/* The one Substack note the address names.
 *
 * A note's page is never just that note. Substack keeps the feed she came from
 * in the same page, hidden, above it, and puts replies below it, and every one
 * of them is marked up identically. Scoring picks whichever is longest, so on
 * 2026-12-26 she clipped one note twice and got somebody else's both times.
 *
 * Guessing is not needed here: the address carries the note's number, and each
 * note's date links to that same number. So find that link, and take the
 * smallest block around it that has something in it. Not the class names,
 * which Substack generates and changes.
 *
 * Must run before `clean`, like the author and the date: the links it looks
 * for sit among the buttons and headers that cleaning takes away.
 *
 * Returns null on any other page, and when the note is not there (a selection
 * of hers has no such link), and the ordinary search carries on.
 */
const isNoteText = (el) => (el.attrs?.class || '').split(/\s+/).includes('ProseMirror');

function noteOnPage(root, url) {
  let id = '';
  try {
    const at = new URL(url);
    if (!/(^|\.)substack\.com$/i.test(at.hostname)) return null;
    id = /\/note\/(c-\d+)\/?$/.exec(at.pathname)?.[1] || '';
  } catch { return null; }
  if (!id) return null;

  const isOwnLink = (el) => el.tag === 'a'
    && (el.attrs?.href || '').split(/[?#]/)[0].endsWith(`/note/${id}`);
  // A face beside a name is a link to a profile; a picture in the note is not.
  const isPicture = (el) => {
    if (el.tag !== 'img') return false;
    for (let p = el.parent; p; p = p.parent) {
      if (p.tag === 'a' && /\/@[^/]+\/?$/.test((p.attrs?.href || '').split(/[?#]/)[0])) return false;
    }
    return true;
  };

  let best = null;
  for (const link of findAll(root, isOwnLink)) {
    let block = link.parent;
    while (block && !find(block, (el) => isNoteText(el) || isPicture(el))) block = block.parent;
    if (!block) continue;
    const parts = findAll(block, (el) => isNoteText(el) || isPicture(el))
      .filter((el, i, all) => !all.some((other) => other !== el && contains(other, el)));
    // The feed can hold the same note cut short, so the fullest copy wins.
    const size = parts.reduce((sum, el) => sum + textOf(el).trim().length, 0);
    if (!best || size > best.size) best = { link, block, parts, size };
  }
  if (!best) return null;

  const writer = find(best.block, (el) => el.tag === 'a'
    && /\/@[^/]+\/?$/.test((el.attrs?.href || '').split(/[?#]/)[0]) && textOf(el).trim());
  return {
    content: { tag: 'div', attrs: {}, children: best.parts, parent: null },
    author: writer ? textOf(writer).replace(/\s+/g, ' ').trim() : '',
  };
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
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    add(host);
    // The name without its domain, because that is what a title says: Equator
    // ends its titles "• EQUATOR", never "• equator.org".
    const label = host.split('.')[0];
    if (label.length > 2) add(label);
  } catch { /* bad url */ }
  return [...names];
}

/** "Article — Site Name" becomes "Article". From the clipper. */
function cleanTitle(title, names) {
  let out = (title || '').replace(/\s+/g, ' ').trim();
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const trimmed = out.replace(new RegExp(`\\s*[|\\u2014\\u2013\\u2022\\-·:]\\s*${escaped}\\s*$`, 'i'), '');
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

/* A date in the future is not a publication date.
 *
 * buddhism-israel.org carries an upcoming-events widget, and the first
 * `<time datetime>` on the page belonged to a retreat two days from now — so a
 * talk from 2018 was filed as written next week. Others in the same widget
 * reached 2034. */
function notYet(iso) {
  const today = new Date().toISOString().slice(0, 10);
  return iso > today;
}

/* An Event's dates are the event's, not the page's. */
function isEvent(entry) {
  const type = entry?.['@type'];
  const types = Array.isArray(type) ? type : [type];
  return types.some((t) => typeof t === 'string' && /event/i.test(t));
}

/**
 * When the page was written.
 *
 * `content` is the article element, once it is known. The `<time>` fallback
 * looks **only inside it**: a page's furniture is full of dates that have
 * nothing to do with the article — an events widget, a list of other posts,
 * a comment — and before this that fallback read the whole document and took
 * whichever came first in the markup.
 *
 * No date is a better answer than the wrong one. Nothing here tries to read a
 * date out of prose: `06/02/2018` cannot be told from `02/06/2018`, and this
 * project does not guess.
 */
function getPublished(root) {
  for (const entry of jsonLd(root)) {
    if (isEvent(entry)) continue;
    const value = entry?.datePublished || entry?.dateCreated;
    if (typeof value === 'string' && value.length >= 8 && !notYet(value.slice(0, 10))) {
      return value.slice(0, 10);
    }
  }
  const meta = metaContent(root,
    'article:published_time', 'og:article:published_time',
    'citation_publication_date', 'date', 'dc.date', 'pubdate');
  if (meta && meta.length >= 8 && !notYet(meta.slice(0, 10))) return meta.slice(0, 10);
  return '';
}

/**
 * A `<time>` inside the article, when the page says nothing in its head.
 *
 * It is asked of the article alone, and that is the whole point: the furniture
 * is full of dates belonging to something else, and the old version read the
 * first `<time>` anywhere in the document.
 *
 * It must be called with the chosen content, after `clean` — which is also why
 * `getPublished` above cannot do it: `clean` removes the `<script>` tags that
 * hold the JSON-LD, so the two halves run at opposite ends of the extraction.
 */
function publishedInContent(content) {
  for (const el of findAll(content, (e) => e.tag === 'time' && e.attrs?.datetime)) {
    const dt = el.attrs.datetime;
    if (dt && dt.length >= 8 && !notYet(dt.slice(0, 10))) return dt.slice(0, 10);
  }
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
  clean, findContent, matches, getTitle, getAuthors, getPublished, publishedInContent,
  isCard, cardCount, proseLength, removeCardLists, holdsArticle,
  metaContent, siteNames, cleanTitle, score, linkDensity,
  JUNK_PATTERN, BYLINE_PATTERN, CONTENT_SELECTORS, NAMED_SHARE,
  noteOnPage, removeBylines, dropRepeatedHeading, unwrapImageLinks,
};
