# Library

**Live:** https://library-beta-beryl.vercel.app

A place to save things worth keeping, and — more to the point — *why* I kept them.

Bookmarks hold a URL and nothing else. Google Keep holds a note and loses the
thing. An Obsidian vault made every save a filing decision, which is the reason
it stopped getting used. This holds the thing *and* the thinking about it,
together, and never asks where to file anything.

It is closest to Keep, with two differences that matter: the content itself is
kept, not a link to it, and anything in here can be written into and edited. A
saved page becomes mine the moment I change it.

## What it does

- **Save a web page.** Paste an address; the page is fetched, stripped of menus,
  carts, breadcrumbs and related-post lists, and stored as Markdown. Links rot —
  a snapshot does not.
- **Clip the page I am on.** A Chrome extension sends the page *as my browser
  sees it* — past the logins, paywall-free pages and script-built sites a
  server cannot reach — straight into the write screen, already extracted. If I
  do not touch it, it saves itself.
- **Share to it from my phone.** An iOS Shortcut of one action puts the library
  in the share sheet of every app. It sends the address, and the server reads
  the page.
- **Save a file.** PDF, image, text or Markdown. Small files are uploaded; large
  ones stay on disk and only the record is kept.
- **Save a thought.** Something with no source but worth writing down.
- **Say why.** The one field that matters, and the only one ever asked for — and
  it is asked once, when saving, not on every page I open afterwards.
- **It works out what a thing is.** On saving, the text goes to a small model
  that picks from five categories I named: buddhism, literature, research,
  my-writing, work-pm-ai. Nothing to tap. The categories are also buttons, but
  only for correcting a wrong guess.
- **Tags that suggest themselves.** A saved page is also matched against the
  tags I already use, and strong hits are filled in. Nothing outside my own
  vocabulary is ever suggested.
- **Hebrew and English, line by line.** A note that mixes them puts each line on
  its own side. A Hebrew line opening with an English book title is still a
  Hebrew line, which is why direction is counted rather than guessed.
- **Read it, and highlight.** Select text and a tooltip offers to keep it, with
  a note saying why.
- **Edit anything.** Title and text, including a clipped page. What is edited is
  the stored Markdown, so a list stays a list, and highlights survive it.
- **Find it again.** Full-text search across every title, every *why* and the
  full text of every saved page — in English and Hebrew.
- **Dates say which date they are.** "Written Aug 2, 2025" where the content
  carries a published date, "Saved Oct 8, 2026" where it does not. Nothing
  guesses: a page whose date cannot be known honestly shows none.

Tags exist and are never required. There are no folders, and there is no plan to
add any.

## What is in it

126 items: 121 clippings read in from an Obsidian vault in December 2026, and
the handful saved since through the app itself. Dates come from the vault's own
records rather than from the day of the import, so the oldest thing here is from
2019.

**The vault's wiki layer is not here.** The import also brought in 111 pages
Claude had written *about* those clippings, and 1,051 connections drawn between
them. They were deleted on 2026-12-16: near-duplicates of the things they
described, answering questions nobody had asked. The clippings are mine; the
pages were not. The vault itself was read and left alone — nothing in it was
moved, changed or deleted, then or since.

**The importer has been removed too.** It was a one-off, not a feature: the
vault is being replaced rather than kept in step, so a button offering to run it
again was only ever going to mislead.

One thing the import left behind on purpose: **`why` is empty on those 121
items.** Only 12 of the vault's notes recorded why they were kept, and a site's
own blurb is not a reason. Blank is honest, and the *why* is a thing this tool
starts, not a backlog to fill in.

## Recognising what something is

Matching words works for `buddhism`, which appears in a dharma talk. It cannot
work for `research` — a research paper does not contain the word "research" —
or for `literature`, or for a post of my own.

So on saving, the opening of the text goes to Claude Haiku with those five
categories and one instruction: say which of these it is, or none. The key lives
in a serverless function and never reaches the browser.

Three rules it is built on:

- **Nothing waits for it.** If it is slow, offline, or has no key, the item
  saves untagged and says nothing. A save that waits on the network is a save I
  stop making.
- **It can only ever answer with my five.** The reply is filtered against that
  list before it reaches the field — so neither the model's invention nor text
  inside the page it just read can put a label there.
- **My correction teaches it nothing.** I fix a wrong label, it is fixed, and
  nothing learns a quiet lesson about me in the background.

This is the only AI in the app, and it runs at save time only. Nothing digests
anything on a schedule. That is deliberate: the vault's wiki layer was exactly
that, and it produced 111 pages answering questions nobody had.

## Highlighting

Select text in an item, the way you select text anywhere, and a small tooltip
offers to highlight it, with or without a note. Click a highlight to read the
note, edit it, or take it away.

The note is the point. The mark says *this mattered*; the note says *why*.

A highlight stores the words and the ~40 characters either side, never a
position in the page. Positions break the moment a page is re-extracted or
edited; the words do not, and the context either side is what tells two copies
of the same sentence apart.

## What is deliberately *not* here

**Folders.** Not reduced — removed. Two attempts proved the point: the Obsidian
vault made every save a filing decision and went unused, and a browser clipper
spent ~370 lines sorting into four folders that were never opened. So the *why*
is the only field ever asked for, tags are suggested and never demanded, and
organisation is derived — search now, connections later.

**Anything that rewrites what I wrote.** A bulk re-read of every saved page once
replaced a poem I had written a third of myself, and there was no history to get
it back from. Nothing in here may assume the stored text is still the web page's.
Re-reading a single page survived that for a while and has gone too: clipping
the page again does the same job from inside the browser, and it keeps my copy
if I have written in it or highlighted it.

**An archive.** It hid a thing and kept the row, which is what delete already
did. There is one way to get rid of something and it is real: the row goes,
with its tags and highlights, and nothing brings it back.

**Downloads.** It was surveyed and left alone: of 113 files, about a third are
passport scans, an ID card, contracts and invoices. A library of things worth
keeping is not where those belong.

## Not yet

**An export.** Everything in here lives in one hosted database I cannot read
without SQL, and delete is permanent now. This is the next thing worth
building.

**Connections**, drawn from my own highlights and reasons rather than from a
link graph. `docs/spec.md` has the whole plan and the reasoning behind it.

File upload has never been tried — no PDF or image has been through it. The
phone works and is used; what is still unproven there is the swipe-to-delete
built on 2026-12-17.

## Setting it up

**1. Create the tables.** In Supabase → SQL Editor → New query, paste all of
`schema.sql` and run it. It is safe to re-run, and it ends with a `select`
listing the tables it made, because "Success. No rows returned" does not mean it
did anything.

**2. Deploy.** Push to GitHub and import the repo in Vercel. No build step.
`config.js` holds only the publishable Supabase key, which is designed to be
public.

**3. Add `LIBRARY_AI_KEY`** in Vercel → Settings → Environment Variables, an
Anthropic API key. Without it everything works except the recogniser, which
stays silent.

**4. Sign in.** This uses the same Supabase project as my diary, so it is the
same account.

## Running it locally

```
npm run dev
```

Then open http://127.0.0.1:4242. The dev server serves the files and runs the
API functions exactly as Vercel does, so the whole app works without deploying.

```
npm test
```

42 tests, no dependencies. The extractor is run against real pages saved from
Substack, Access to Insight, SuttaCentral, Wikipedia and a WordPress site that
once returned its own shopping cart instead of the article.

## How it is built

No dependencies, no build step, nothing to install — every file can be read as
it is.

```
index.html  app.js  style.css   the whole interface
config.js                        which Supabase project to talk to
schema.sql                       the tables, search and security rules
api/extract.js                   fetches a page and pulls the article out of it
api/categorise.js                works out what a saved text is
lib/html.js                      a small HTML parser
lib/readable.js                  finds the article, strips the furniture
lib/markdown.js                  turns what it finds into Markdown
lib/supabase.js                  one place the project's keys are read from
dev.js                           local server, stands in for Vercel
test/                            node --test, no framework
docs/spec.md                     what this is and why, in full
docs/notes/                      the decisions, the bugs and the history
docs/ai-pages-delete.sql         how the AI's pages were removed
docs/undo-import.sql             taking the vault import back out
```

The browser writes to Supabase directly. Row level security decides what may be
written, so there is no server to trust and no secret key in the repo. Two
server-side pieces exist, and only because a browser cannot do them: `extract`
fetches another site's page, and `categorise` holds the Anthropic key. Neither
writes anything — the writing is done by the signed-in browser.
