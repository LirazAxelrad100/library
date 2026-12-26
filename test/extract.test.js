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

// --- lists of other posts, and layout wrappers that read as furniture --------
//
// Found on a real save: a talk on buddhism-israel.org came back as the site's
// shopping cart, its breadcrumbs, and five links to other talks, with the talk
// itself missing. Three separate causes, one per test below.

const CARD = (n) => `
  <div class="card">
    <h3><a href="/other-${n}">Another piece entirely, number ${n}</a></h3>
    <div class="tags"><a href="/t/a">one</a><a href="/t/b">two</a></div>
    <p>An excerpt long enough to count as a sentence of prose, which is exactly
       why a list of these can out-score the article it sits under, number ${n}.</p>
  </div>`;

const PAGE_WITH_RELATED = `<html><body>
  <div class="page">
    <div class="article-text">
      <p>${'The article itself, which is what was saved and what should come back. '.repeat(12)}</p>
      <p>${'A second paragraph of the same article, so the prose is clearly the bulk of this page. '.repeat(12)}</p>
    </div>
    <div class="more"><h3>More items</h3>
      <div class="cards">${CARD(1)}${CARD(2)}${CARD(3)}${CARD(4)}</div>
    </div>
  </div>
</body></html>`;

test('a list of other posts is dropped, heading and all', () => {
  const tree = parse(PAGE_WITH_RELATED);
  readable.clean(tree);
  const text = textOf(tree);
  assert.ok(text.includes('The article itself'));
  assert.ok(!text.includes('Another piece entirely'), 'the cards are gone');
  assert.ok(!text.includes('More items'), 'and so is the heading that named them');
});

test('the article wins once the related list is out of the way', () => {
  const tree = parse(PAGE_WITH_RELATED);
  readable.clean(tree);
  const body = readable.findContent(tree);
  assert.ok(textOf(body).includes('The article itself'));
  assert.ok(!textOf(body).includes('Another piece'));
});

test('an index page is not emptied by the same rule', () => {
  // Here the list of links *is* the page: there is no article under it, so
  // removing the cards would leave nothing at all.
  const tree = parse(`<html><body><div class="listing">
    ${CARD(1)}${CARD(2)}${CARD(3)}${CARD(4)}${CARD(5)}
  </div></body></html>`);
  readable.clean(tree);
  assert.ok(textOf(tree).includes('Another piece entirely'));
});

test('two sections with linked headings are not a list', () => {
  const tree = parse(`<html><body><div class="article-text">
    <h3><a href="#a">Part one</a></h3><p>${'Prose. '.repeat(20)}</p>
    <h3><a href="#b">Part two</a></h3><p>${'More prose. '.repeat(20)}</p>
  </div></body></html>`);
  readable.clean(tree);
  assert.ok(textOf(tree).includes('Part one'));
});

test('a cart, a breadcrumb trail and a widget are furniture', () => {
  const tree = parse(`<html><body>
    <div class="site-header-cart"><p>Continue shopping, your basket is empty</p></div>
    <div class="breadcrumbs"><a href="/">Home</a> / <a href="/library">Library</a></div>
    <div class="widget woocommerce widget_shopping_cart"><p>Total cost of products</p></div>
    <div class="article-text"><p>${'The article itself. '.repeat(20)}</p></div>
  </body></html>`);
  readable.clean(tree);
  const text = textOf(tree);
  assert.ok(text.includes('The article itself'));
  assert.ok(!text.includes('Continue shopping'));
  assert.ok(!text.includes('Total cost'));
  assert.ok(!text.includes('Library'));
});

test("the body's own class list is never read as furniture", () => {
  // WordPress writes its plugin list into <body class="…">, and one of those
  // plugins is called woocommerce. Matching it there removes the document.
  const tree = parse('<html><body class="woocommerce-active tribe-no-js menu-open">'
    + `<div class="article-text"><p>${'Still here. '.repeat(20)}</p></div></body></html>`);
  readable.clean(tree);
  assert.ok(textOf(tree).includes('Still here'));
});

test('a layout wrapper named after a sidebar keeps its <main>', () => {
  // dhammatalks.org wraps every sutta in <div class="container-with-sidebar">.
  const tree = parse('<html><body><div class="container-with-sidebar">'
    + `<main><p>${'The sutta itself. '.repeat(20)}</p></main></div></body></html>`);
  readable.clean(tree);
  assert.ok(textOf(tree).includes('The sutta itself'));
  const body = readable.findContent(tree);
  assert.ok(textOf(body).includes('The sutta itself'));
});

test('a subheading is never junk because of its own class', () => {
  /* Her second report on the same capture, 2026-12-16: "her subtitles were
     removed". Substack puts class="header-anchor-post" on every subheading in
     a post — it is the anchor link beside it — and JUNK_PATTERN matched
     "header-". All eleven subheadings of the article were deleted and it came
     back as one wall of text.

     Fourth time a thing has been removed for what it is called. A heading is
     structure: it is never furniture on the strength of its own class. */
  const tree = parse('<html><body><div class="post-content">'
    + '<h2 class="header-anchor-post">1. Crying at work</h2>'
    + '<p>' + 'Some real text. '.repeat(30) + '</p>'
    + '</div></body></html>');
  readable.clean(tree);
  assert.ok(textOf(tree).includes('Crying at work'),
    'the subheading was removed because its class contains "header-"');
});

test('a heading inside real furniture still goes with it', () => {
  // The other half: nothing is kept that was not kept before, except a heading
  // standing on its own. One inside a footer is removed because the footer is.
  const tree = parse('<html><body>'
    + '<div class="post-content"><p>' + 'The article. '.repeat(30) + '</p></div>'
    + '<footer class="site-footer"><h2>Follow us</h2><p>Links and things</p></footer>'
    + '</body></html>');
  readable.clean(tree);
  assert.ok(!textOf(tree).includes('Follow us'));
});

test('a numbered subheading is not escaped into a backslash', () => {
  // "### 1\. Crying at work" — correct markdown, and one more thing to read
  // past in a screen that shows the stored text as text. After "### " a number
  // cannot start a list, so the guard is not needed there.
  const md = toMarkdown(parse('<h3>1. Crying at work</h3>'), 'https://example.test');
  assert.ok(md.includes('### 1. Crying at work'), md);
  // Outside a heading it must still be escaped, or it becomes a list.
  const para = toMarkdown(parse('<p>2. not a heading</p>'), 'https://example.test');
  assert.ok(para.includes('2\\. not a heading'), para);
});

test('a Substack post survives being called a newsletter', () => {
  /* Her first real capture, 2026-12-16. Substack wraps every post in
     <article class="typography newsletter-post post">, the junk pattern matched
     "newsletter", and the article was deleted whole: the title, the writer and
     the link all arrived and the text was two stray headings left outside it.

     There is no <main> anywhere on the page, so the guard that saved
     dhammatalks.org could not help. What identifies this one is that it holds
     a container the extractor already knows is an article body. */
  const tree = parse('<html><body>'
    + '<article class="typography newsletter-post post">'
    + '<div class="available-content"><p>' + 'The real article. '.repeat(40) + '</p></div>'
    + '</article>'
    + '</body></html>');
  readable.clean(tree);
  assert.ok(textOf(tree).includes('The real article'),
    'the post was removed because its wrapper is called newsletter-post');
});

test('a newsletter signup box is still removed, article on the page or not', () => {
  // The other half of the same rule: being spared is for something that holds
  // an article body, not for anything with "newsletter" in its class.
  const tree = parse('<html><body>'
    + '<div class="post-content"><p>' + 'The real article. '.repeat(40) + '</p></div>'
    + '<div class="newsletter-signup"><p>' + 'Subscribe for more. '.repeat(40) + '</p></div>'
    + '</body></html>');
  readable.clean(tree);
  assert.ok(textOf(tree).includes('The real article'));
  assert.ok(!textOf(tree).includes('Subscribe for more'),
    'a signup box with a lot of words in it is still a signup box');
});

test('a small box is never spared, however it is named', () => {
  // The size guard: the selector scan is not even reached below 400 characters,
  // so a short "related" or "newsletter" strip goes as it always did.
  const tree = parse('<html><body>'
    + '<div class="related"><div class="post-content"><p>Other posts</p></div></div>'
    + '<p>' + 'The real article. '.repeat(40) + '</p>'
    + '</body></html>');
  readable.clean(tree);
  assert.ok(!textOf(tree).includes('Other posts'));
});

test('a real sidebar beside <main> still goes', () => {
  const tree = parse('<html><body><div class="wrap">'
    + `<main><p>${'The article. '.repeat(20)}</p></main>`
    + '<div class="sidebar"><p>Subscribe to the newsletter today, every week.</p></div>'
    + '</div></body></html>');
  readable.clean(tree);
  assert.ok(textOf(tree).includes('The article'));
  assert.ok(!textOf(tree).includes('Subscribe to the newsletter'));
});

test("a list of likes and reblogs goes, a footnote stays", () => {
  // Tumblr ends a post with <ol class="notes"> — thirty lines of avatars and
  // "liked this". Access to Insight and dhammatalks.org use the *singular*
  // class="note" for footnotes, which are the text. Plural goes, singular stays.
  const tree = parse(`<html><body><main>
    <p>${'The poem itself, line after line of it. '.repeat(8)}</p>
    <div class="note"><p>${'A footnote that belongs to the text. '.repeat(8)}</p></div>
    <ol class="notes">
      <li class="note like"><a href="/a">someone</a> liked this</li>
      <li class="note reblog"><a href="/b">someone else</a> reblogged this</li>
    </ol>
  </main></body></html>`);
  readable.clean(tree);
  const text = textOf(tree);
  assert.ok(text.includes('The poem itself'));
  assert.ok(text.includes('A footnote that belongs'), 'a singular note is content');
  assert.ok(!text.includes('liked this'), 'the plural notes list is furniture');
});

// --- what a clipped post should not arrive carrying -----------------------

test('pictures keep their place, and their addresses go to the foot', () => {
  const { withImageRefs } = require('../api/extract.js');
  const out = withImageRefs('![cover](https://x.test/a/cover.webp)\n\ntext\n\n![](https://x.test/a/01.webp)');
  assert.ok(out.includes('![cover][1]'), 'the picture is still where it was');
  assert.ok(out.includes('![][2]'), 'a picture with no alt text is still a picture');
  assert.ok(!/\(https:/.test(out.split('\n\n[1]:')[0]), 'no address is left in the text');
  assert.ok(out.trimEnd().endsWith('[2]: https://x.test/a/01.webp'), 'the addresses are at the foot');
});

test('the same picture twice gets one address', () => {
  const { withImageRefs } = require('../api/extract.js');
  const out = withImageRefs('![a](https://x.test/1.png)\n\n![b](https://x.test/1.png)');
  assert.ok(out.includes('![a][1]') && out.includes('![b][1]'));
  assert.equal((out.match(/^\[1\]: /gm) || []).length, 1);
});

test("the page's own title is not printed again at the top of the text", () => {
  const tree = parse('<article><h1>What else</h1><p>The first real sentence of it.</p></article>');
  readable.dropRepeatedHeading(tree, 'What else — Liraz Axelrad');
  assert.ok(!/What else/.test(textOf(tree)), 'the repeated heading is gone');
  assert.ok(/first real sentence/.test(textOf(tree)), 'the article is untouched');
});

test('a heading that repeats the title in the middle of a piece stays', () => {
  const tree = parse('<article><p>An opening paragraph that came first.</p><h2>What else</h2><p>More.</p></article>');
  readable.dropRepeatedHeading(tree, 'What else');
  assert.ok(/What else/.test(textOf(tree)), "a writer's own heading is not furniture");
});

test('a byline block goes, and a long one with the same name does not', () => {
  // Her blog, 2026-12-17: the author's picture, a link with their name and a
  // date arrived at the top of the saved text as "multiple links and no text".
  const tree = parse('<article><div class="byline"><img src="/me.jpg" alt="">'
    + '<div class="who"><a href="/about">Liraz Axelrad</a></div>'
    + '<div class="when"><time datetime="2026-11-27">27 November 2026</time> · Berlin</div></div>'
    + '<p>The article itself.</p></article>');
  readable.removeBylines(tree);
  assert.ok(!/Liraz Axelrad/.test(textOf(tree)) && !/November/.test(textOf(tree)));
  assert.ok(/The article itself/.test(textOf(tree)));

  const prose = parse(`<article><div class="post-meta">${'word '.repeat(40)}</div></article>`);
  readable.removeBylines(prose);
  assert.ok(textOf(prose).trim().length > 100, 'a name is not evidence: prose stays');
});

// Substack wraps every picture in a link to the same picture. Left alone, that
// is a reference-shortened image followed by the whole CDN address in
// brackets, in the middle of what she is reading.
test('a link that holds nothing but a picture is unwrapped', () => {
  const src = 'https://substackcdn.com/image/fetch/$s_!MmXQ!,f_auto/pic.png';
  const page = `<html><head><title>P</title></head><body><article>
    <p>${'word '.repeat(60)}</p>
    <div class="captioned-image-container"><a href="${src}"><img src="${src}"></a></div>
  </article></body></html>`;
  const out = extract(page, 'https://sub.test/p/1');
  assert.ok(out.body.includes('![][1]'), out.body.slice(0, 200));
  assert.ok(!out.body.includes(`](${src})`), 'the link address is gone');
  assert.ok(out.body.includes(`[1]: ${src}`), 'the picture is still addressed');
});

test('a link with words of its own keeps its address', () => {
  const page = `<html><head><title>P</title></head><body><article>
    <p>${'word '.repeat(60)}</p>
    <p>See <a href="https://x.test/there">the source</a>, with a picture
      <a href="https://x.test/p"><img src="https://x.test/p.png"></a></p>
  </article></body></html>`;
  const out = extract(page, 'https://sub.test/p/2');
  assert.ok(out.body.includes('[the source](https://x.test/there)'), out.body);
  assert.ok(!out.body.includes('](https://x.test/p)'), 'the picture link is gone');
});

// A Substack note has no title, so the page lends it the writer's profile line.
test('a profile line is not a title, and the site is not an author', () => {
  const page = `<html><head>
    <title>John Cutler (@cutlefish)</title>
    <meta property="og:site_name" content="Substack">
    <meta name="author" content="John Cutler">
    <meta name="author" content="Substack">
    </head><body><div class="ProseMirror"><p>${'A non-trivial share of teams believe the role of product is to triage feedback. '.repeat(3)}</p></div></body></html>`;
  const out = extract(page, 'https://substack.com/@cutlefish/note/c-1');
  assert.ok(!/\(@cutlefish\)/.test(out.title), out.title);
  assert.ok(out.title.startsWith('A non-trivial share'), out.title);
  assert.equal(out.author, 'John Cutler');
});

test('an ordinary article keeps its own title', () => {
  const page = `<html><head><title>What the robots missed | Substack</title>
    <meta property="og:site_name" content="Substack"></head>
    <body><article><p>${'word '.repeat(60)}</p></article></body></html>`;
  const out = extract(page, 'https://x.substack.com/p/1');
  assert.equal(out.title, 'What the robots missed');
});

// Equator marks its cookie notice up as <article> and its essay as <section>.
// 2026-12-17: 5,000 words of Arundhati Roy were thrown away for 32 about cookies.
test('a named container has to hold its share of the prose', () => {
  const essay = `<p>${'The auguries are raining down hard and the age of it is upon us. '.repeat(40)}</p>`;
  const page = `<html><head><title>Apocalypse Now and Then • EQUATOR</title></head><body>
    <article class="fixed bottom-3 bg-lime"><p>We use only essential cookies necessary
      for site function and rely on a cookie-free analytics tool to understand
      readership, ensuring your privacy is protected and uninterrupted.</p></article>
    <main><section class="block-richtext">${essay}</section></main>
  </body></html>`;
  const out = extract(page, 'https://www.equator.org/articles/x');
  assert.ok(out.words > 300, `only ${out.words} words came back`);
  assert.ok(!/essential cookies/.test(out.body), 'the cookie notice was saved as the article');
  assert.equal(out.title, 'Apocalypse Now and Then');   // "• EQUATOR" is the site
});

test('a named container that is the article still wins', () => {
  const page = `<html><head><title>A post</title></head><body>
    <div class="wrapper"><article class="post-content">
      <p>${'Real sentences, long enough to count toward the score of this block. '.repeat(20)}</p>
    </article>
    <aside><p>${'A sidebar with some words in it as well, not nothing at all. '.repeat(3)}</p></aside>
    </div></body></html>`;
  const out = extract(page, 'https://x.test/p');
  assert.ok(out.body.includes('Real sentences'), out.body.slice(0, 120));
  assert.ok(!out.body.includes('A sidebar'), 'the sidebar came with it');
});

/* 2026-12-26: she clipped one note twice and got somebody else's both times.
 * Substack keeps the feed hidden in the same page, with replies below. */
const noteBlock = (id, handle, name, text, extra = '') => `<div><div>
  <a href="https://substack.com/@${handle}?utm_source=x"><img src="https://x.test/${handle}.jpg"></a>
  <a href="https://substack.com/@${handle}">${name}</a>
  <a href="/@${handle}/note/${id}">3d</a><button>Subscribe</button></div>
  <div><div class="ProseMirror FeedProseMirror"><p>${text}</p></div></div>${extra}
  <div><a href="/note/${id}/restacks">1 Restack</a></div></div>`;
const NOTE_URL = 'https://substack.com/@tess/note/c-222';
const notePage = (own) => `<html><head><title>Tess (@tess)</title></head><body>
  <div role="region">${noteBlock('c-111', 'other', 'Other', 'A much longer note from the feed. '.repeat(30))}
    ${noteBlock('c-222', 'tess', 'Tess', 'Lead with')}</div>
  <main>${own}${noteBlock('c-333', 'fan', 'Fan', 'A long reply to it. '.repeat(30))}</main></body></html>`;

test('a Substack note is the one in the address, not the longest on the page', () => {
  const out = extract(notePage(noteBlock('c-222', 'tess', 'Tess', 'Lead with the answer, then the reasons.',
    '<div><img src="https://x.test/chart.png"></div>')), NOTE_URL);
  assert.ok(out.body.includes('Lead with the answer, then the reasons.'), out.body);
  assert.ok(!/longer note|long reply|Restack|Subscribe|3d/.test(out.body), out.body);
  assert.ok(out.body.includes('chart.png'), 'the note\'s own picture is kept');
  assert.ok(!out.body.includes('tess.jpg'), 'the face beside the name is not');
  assert.equal(out.author, 'Tess');
  assert.ok(out.title.startsWith('Lead with the answer'), out.title);
  assert.equal(troubleWith(out), '', 'a short note is not a failed page');
});

test('a selection on a note page is still what she selected', () => {
  const out = extract(`<html><head><title>Tess (@tess)</title></head><body><article>
    <p>${'Words she picked out of a reply. '.repeat(10)}</p></article></body></html>`, NOTE_URL);
  assert.ok(out.body.includes('Words she picked'), out.body);
});
