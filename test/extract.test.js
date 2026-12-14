// Run with: npm test   (node --test, no dependencies)

const { test } = require('node:test');
const assert = require('node:assert');

const { parse, textOf, find, findAll } = require('../lib/html.js');
const readable = require('../lib/readable.js');
const { toMarkdown } = require('../lib/markdown.js');
const { extract, isPrivateAddress, troubleWith, needsRawFallback, describeNetworkError } = require('../api/extract.js');

// --- the parser ------------------------------------------------------------

test('decodes named, decimal and hex entities', () => {
  const tree = parse('<p>a &amp; b &#39;c&#39; &#x2014; d &nbsp;e</p>');
  assert.equal(textOf(tree), "a & b 'c' — d  e");
});

test('an unclosed <p> does not swallow the rest of the page', () => {
  const tree = parse('<p>one<p>two<p>three');
  assert.equal(findAll(tree, (e) => e.tag === 'p').length, 3);
});

test('markup inside a script does not become elements, and clean removes it', () => {
  const tree = parse('<div><p>real</p><script>var a = "</p><p>fake";</script></div>');
  const div = find(tree, (e) => e.tag === 'div');
  // The <p> inside the string is text, not a tag: there is one real paragraph.
  assert.equal(findAll(div, (e) => e.tag === 'p').length, 1);
  // The script's text is still in the tree until it is cleaned away...
  readable.clean(tree);
  // ...and then it is gone, which is what reaches the snapshot.
  assert.ok(!textOf(div).includes('fake'));
  assert.ok(textOf(div).includes('real'));
});

test('a stray closing tag does not unwind the tree', () => {
  const tree = parse('<div><p>one</p></span><p>two</p></div>');
  const div = find(tree, (e) => e.tag === 'div');
  assert.equal(findAll(div, (e) => e.tag === 'p').length, 2);
});

test('attributes survive without quotes', () => {
  const tree = parse('<div class=post-content id=main><p>x</p></div>');
  const div = find(tree, (e) => e.tag === 'div');
  assert.equal(div.attrs.class, 'post-content');
  assert.equal(div.attrs.id, 'main');
});

// --- markdown --------------------------------------------------------------

test('headings, emphasis and links', () => {
  const md = toMarkdown(parse('<h2>Title</h2><p>a <strong>bold</strong> <em>word</em> and <a href="/x">link</a></p>'), 'https://e.com/post/');
  assert.match(md, /^## Title/m);
  assert.match(md, /\*\*bold\*\*/);
  assert.match(md, /\*word\*/);
  assert.match(md, /\[link\]\(https:\/\/e\.com\/x\)/);
});

test('nested lists keep their shape', () => {
  const md = toMarkdown(parse('<ul><li>one</li><li>two<ul><li>inner</li></ul></li></ul>'));
  assert.match(md, /- one/);
  assert.match(md, /- two/);
  assert.match(md, /inner/);
});

test('blockquotes are prefixed on every line', () => {
  const md = toMarkdown(parse('<blockquote><p>one</p><p>two</p></blockquote>'));
  assert.ok(md.split('\n').filter((l) => l.trim()).every((l) => l.startsWith('>')));
});

test('tables get a header separator', () => {
  const md = toMarkdown(parse('<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>'));
  assert.match(md, /\| a \| b \|/);
  assert.match(md, /\| --- \| --- \|/);
});

test('relative image sources are made absolute', () => {
  const md = toMarkdown(parse('<p><img src="/img/a.png" alt="pic"></p>'), 'https://e.com/post/');
  assert.match(md, /!\[pic\]\(https:\/\/e\.com\/img\/a\.png\)/);
});

test('Hebrew text passes through untouched', () => {
  const md = toMarkdown(parse('<p>משני דברים אני חוששת</p>'));
  assert.equal(md, 'משני דברים אני חוששת');
});

// --- finding the article ---------------------------------------------------

const PROSE = '<p>' + 'This is a real sentence of article prose. '.repeat(6) + '</p>';

test('a known content wrapper is preferred', () => {
  const tree = parse(`<body><nav>menu</nav><div class="post-content">${PROSE}</div></body>`);
  readable.clean(tree);
  const content = readable.findContent(tree);
  assert.equal(content.attrs.class, 'post-content');
});

test('page furniture is stripped', () => {
  const tree = parse(`<body><div class="share-buttons">Share this</div><article>${PROSE}</article></body>`);
  readable.clean(tree);
  const md = toMarkdown(readable.findContent(tree));
  assert.ok(!md.includes('Share this'));
});

// This is the regression that two of her own Substack posts exposed: the post
// body sits at the top level with no wrapper, and the only <div> on the page is
// a subscribe widget. Scoring only containers made the widget win, and the post
// came back with zero words.
test('content at the top level with no wrapper is still found', () => {
  const tree = parse(
    `${PROSE}<div class="subscription-widget-wrap-editor"><p>Subscribe now</p></div>${PROSE}`,
  );
  readable.clean(tree);
  const md = toMarkdown(readable.findContent(tree));
  assert.ok(md.includes('real sentence of article prose'), 'the prose should survive');
  assert.ok(md.length > 200, `expected the body, got ${md.length} characters`);
});

test('the tightest wrapper around the prose wins over its parents', () => {
  const tree = parse(`<body><div id="outer"><div id="inner">${PROSE}</div></div></body>`);
  readable.clean(tree);
  assert.equal(readable.findContent(tree).attrs.id, 'inner');
});

// --- titles ----------------------------------------------------------------

test('the site name is trimmed off the title', () => {
  const html = `<html><head><meta property="og:site_name" content="Liraz"><title>A Post | Liraz</title></head><body>${PROSE}</body></html>`;
  assert.equal(extract(html, 'https://lirazaxelrad.substack.com/p/a').title, 'A Post');
});

test('a fragment with no <title> falls back to its first heading', () => {
  assert.equal(extract(`<h1>Waiting in October</h1>${PROSE}`, 'https://e.com/p/x').title, 'Waiting in October');
});

test('a fragment with no heading is named after its first words, never a URL', () => {
  const out = extract(`<p><img src="https://e.com/a.png"></p>${PROSE}`, 'https://e.com/p/x');
  assert.ok(!out.title.startsWith('http'), `title should not be a URL, got: ${out.title}`);
  assert.ok(!out.title.startsWith('!'), `title should not be an image, got: ${out.title}`);
  assert.match(out.title, /This is a real sentence/);
});

test('an empty page reports no words rather than throwing', () => {
  const out = extract('<p></p>', 'https://e.com/p/x');
  assert.equal(out.words, 0);
});

// --- metadata --------------------------------------------------------------

test('author and date come from JSON-LD', () => {
  const html = `<html><head><script type="application/ld+json">
    {"@type":"Article","author":{"name":"Liraz Axelrad"},"datePublished":"2026-03-04T10:00:00Z"}
  </script><title>T</title></head><body>${PROSE}</body></html>`;
  const out = extract(html, 'https://e.com/p/x');
  assert.equal(out.author, 'Liraz Axelrad');
  assert.equal(out.source_date, '2026-03-04');
});

test('broken JSON-LD does not fail the whole extraction', () => {
  const html = `<html><head><script type="application/ld+json">{ not json </script><title>T</title></head><body>${PROSE}</body></html>`;
  assert.equal(extract(html, 'https://e.com/p/x').title, 'T');
});

// --- not a network probe ---------------------------------------------------

test('private and reserved addresses are recognised', () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1',
    '169.254.169.254', '0.0.0.0', '100.64.0.1', '::1', 'fd00::1', 'fe80::1']) {
    assert.ok(isPrivateAddress(ip), `${ip} should be treated as private`);
  }
});

test('ordinary public addresses are allowed', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700::1111']) {
    assert.ok(!isPrivateAddress(ip), `${ip} should be allowed`);
  }
});

// --- regressions found against live pages ----------------------------------

// Access to Insight keeps the sutta's name only in <title>; the first <h1> on the
// page belongs to the "Notes" section near the bottom. Reading h1 before title
// named a 1,336-word sutta "Notes".
test('<title> beats a stray first <h1>', () => {
  const html = `<html><head><title>Dhammacakkappavattana Sutta: Setting the Wheel in Motion</title></head>
    <body>${PROSE}<h1>Notes</h1><p>1. A footnote.</p></body></html>`;
  assert.match(extract(html, 'https://www.accesstoinsight.org/x.html').title, /^Dhammacakkappavattana/);
});

test('a fragment still falls back to its <h1>', () => {
  assert.equal(extract(`<h1>Real Heading</h1>${PROSE}`, 'https://e.com/x').title, 'Real Heading');
});

// SuttaCentral answers a server-side fetch with "unsupported browser" — 39 words
// of real text, so no word count catches it. Saving that as the article would be
// worse than saying what happened.
test('a JavaScript shell is reported, not saved as the article', () => {
  const note = troubleWith({
    title: 'SuttaCentral',
    body: "# Oh no!\n### It looks like you're using an unsupported browser.",
    words: 39,
  });
  assert.match(note, /builds its pages in the browser/);
});

test('a real article gets no warning', () => {
  assert.equal(troubleWith({ title: 'A sutta', body: 'word '.repeat(400), words: 400 }), '');
});

test('a nearly empty page is reported as thin', () => {
  assert.match(troubleWith({ title: 'x', body: 'short', words: 1 }), /Very little text/);
});

// --- network failures ------------------------------------------------------

// Yahoo Finance answers with a wall of Set-Cookie headers, past the 16 KB cap
// Node's fetch enforces with no way to raise it. The connection dies and reports
// only "Headers Overflow Error". The lower-level client accepts maxHeaderSize,
// so that one failure — and only that one — falls back to it.
test('a headers overflow falls back to the lower-level client', () => {
  const err = new Error('fetch failed');
  err.cause = { code: 'UND_ERR_HEADERS_OVERFLOW', message: 'Headers Overflow Error' };
  assert.ok(needsRawFallback(err));
});

test('other network failures do not fall back', () => {
  for (const code of ['ECONNRESET', 'ENOTFOUND', 'ECONNREFUSED', 'CERT_HAS_EXPIRED']) {
    const err = new Error('fetch failed');
    err.cause = { code, message: code };
    assert.ok(!needsRawFallback(err), `${code} should not fall back`);
  }
});

test('"fetch failed" is never what the person is shown', () => {
  const cases = [
    ['ECONNRESET', /closed the connection/],
    ['ENOTFOUND', /could not be found/],
    ['ECONNREFUSED', /refused the connection/],
    ['CERT_HAS_EXPIRED', /security certificate/],
    ['UND_ERR_CONNECT_TIMEOUT', /took too long/],
  ];
  for (const [code, expected] of cases) {
    const err = new Error('fetch failed');
    err.cause = { code, message: code };
    const said = describeNetworkError(err, 'https://finance.yahoo.com/x');
    assert.match(said, expected);
    assert.ok(!/^fetch failed$/.test(said));
    assert.match(said, /finance\.yahoo\.com/);
  }
});
