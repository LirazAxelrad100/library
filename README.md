# Library

**Live:** https://library-beta-beryl.vercel.app

A place to save things worth keeping, and — more to the point — *why* I kept them.

Bookmarks hold a URL and nothing else. Keep holds a note and loses the thing. An
Obsidian vault made every save a filing decision, which is the reason it stopped
getting used. This holds the thing and the thinking about it, together, and never
asks where to file anything.

## What it does today (phases 1 and 2)

- **Save a web page.** Paste an address; the page is fetched, stripped of menus
  and share buttons, and stored as Markdown. Links rot — a snapshot does not.
- **Save a file.** PDF, image, text or Markdown. Small files are uploaded; large
  ones stay on disk and only the record is kept.
- **Save a thought.** Something with no source but worth writing down.
- **Say why.** The one field that matters, and the only one ever asked for.
- **Find it again.** Full-text search across every title, every *why* and the full
  text of every saved page — in English and Hebrew.
- **Time line, Cards, WIKI AI, Archived.** The first two are everything you
  have, drawn two ways: a stream to read down, or a grid to scan. WIKI AI is the
  111 notes Claude wrote from the vault. Archived is the only one you set by
  hand.
- **Highlight while you read.** Select text and a tooltip offers to keep it,
  with a note saying why — which is what the AI reads when it starts proposing
  connections.
- **Tags that suggest themselves.** A saved page is matched against the tags you
  already use, and the strong hits are filled in for you to keep or delete.
  Nothing outside your own vocabulary is ever suggested.
- **See the connections.** Every `[[link]]` drawn in the vault is a real
  connection here — open an item and it lists what it links to and what links
  back, each one a click away.
- **Click a tag to filter.** Tags are suggested, never required, and an item can
  carry several. Renaming a tag onto one that already exists merges the two.
- **Dates say which date they are.** "Written Aug 2, 2025" where the content
  carries a published date, "Saved Oct 8, 2026" where it does not.

Tags exist and are never required. There are no folders, and there is no plan
to add any.

## Where the 232 items came from (phase 2, done and finished with)

The Obsidian vault was read in once, in December 2026: 232 notes, the 1,051
`[[wiki links]]` between them turned into real connections, 215 tags, and dates
taken from the vault's own records rather than from today — so the oldest thing
in the library is from 2019, not from the day it arrived. The 111 WIKI pages
Claude had written are tagged `claude-written` and live under **WIKI AI**; the
121 clippings are the things she saved herself. The vault was read and left
alone; nothing was moved, changed or deleted.

**The importer has since been removed.** It was a one-off, not a feature: the
vault is being replaced rather than kept in step, so a button offering to import
it again was only ever going to mislead. `api/scan.js`, `lib/vault.js` and
`lib/frontmatter.js` are in the git history if they are ever wanted again.

Two things it left behind, on purpose:

- **`why` is empty on the imported items.** Only 12 of the notes recorded why
  they were kept, and a site's own blurb is not a reason. Blank is honest.
- **It can still be undone.** Every imported item's id begins `vault-`, so
  `docs/undo-import.sql` takes the whole import back out in one statement.
- **The 111 WIKI pages are tagged `claude-written`**, because they are: the
  vault's wiki layer was written by Claude from her sources, not typed by her.

## Highlighting

Select text in an item, the way you select text anywhere, and a small tooltip
offers to highlight it. Click a highlight and you can add a note to it, or take
it away.

The note is the point. The mark says *this mattered*; the note says *why*, and
that is what the AI reads when it starts proposing connections — a mark on its
own is a keyword match waiting to happen.

A highlight stores the words and the ~40 characters either side, never a
position in the page. Positions break the moment a page is re-extracted; the
words do not, and the context either side is what tells two copies of the same
sentence apart.

## What is deliberately *not* here

**Folders.** Not reduced — removed. Two attempts proved the point: the Obsidian
vault made every save a filing decision and went unused, and the clipper spent
~370 lines sorting into four folders that were never opened. So the *why* is the
only field ever asked for, tags are suggested and never demanded, and
organisation is derived — search now, AI links later.

A card does show which vault folder a note came from, but that is provenance,
the same job the hostname does for a web page. Nothing groups or filters by it.

**Downloads.** It was surveyed and left alone: of 113 files, about a third are
passport scans, an ID card, contracts and invoices. A library of things worth
keeping is not where those belong.

## Not yet

Highlighting (phase 3), a new way of saving (phase 4), AI connections (phase 5).
`docs/spec.md` has the whole plan and the reasoning behind it.

## Setting it up

**1. Create the tables.** In Supabase → SQL Editor → New query, paste all of
`schema.sql` and run it. This uses the *same project as the diary*, on purpose:
both tables sit side by side so a later phase can connect a saved article to what
was being written that week.

**2. Deploy.** Push to GitHub and import the repo in Vercel. There is no build
step and nothing to configure — `config.js` holds only the publishable key, which
is designed to be public. (Already done: the live site is above.)

**3. Sign in** with the diary's email and password. It is the same account.

## Running it locally

```
npm run dev
```

Then open http://127.0.0.1:4242. The dev server serves the files and runs
`api/extract` exactly as Vercel does, so the whole app works without deploying.

```
npm test
```

33 tests, no dependencies. The extractor is run against real pages saved from
Substack, Access to Insight and SuttaCentral.

## How it is built

No dependencies, no build step, nothing to install — the same rule as the Wiki
Clipper, and for the same reason: every file can be read as it is.

```
index.html  app.js  style.css   the whole interface
config.js                        which Supabase project to talk to
schema.sql                       the tables, search and security rules
api/extract.js                   fetches a page and pulls the article out of it
lib/html.js                      a small HTML parser
lib/readable.js                  finds the article, strips the furniture
lib/markdown.js                  turns what it finds into Markdown
dev.js                           local server, stands in for Vercel
test/                            node --test, no framework
docs/spec.md                     what this is and why, in full
docs/undo-import.sql             taking an import back out
```

The browser writes to Supabase directly. Row level security decides what may be
written, so there is no server to trust and no secret key anywhere in the repo.
One server-side piece exists, and only because a browser is not allowed to do
it: `api/extract` fetches another site's page. It holds no key and writes
nothing — the writing is done by the signed-in browser.
