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
- **Inbox, Kept, Archived.** An unreviewed save is not a failure, it is an inbox.
- **See the connections.** Every `[[link]]` drawn in the vault is a real
  connection here — open an item and it lists what it links to and what links
  back, each one a click away.
- **Click a tag to filter.** Tags are suggested, never required, and an item can
  carry several. Renaming a tag onto one that already exists merges the two.
- **Dates say which date they are.** "Written Aug 2, 2025" where the content
  carries a published date, "Saved Oct 8, 2026" where it does not.

Tags exist and are never required. There are no folders, and there is no plan
to add any.

## Bringing the Obsidian vault in (phase 2)

Run it locally, sign in, and press **Import vault**. It reads
`~/Documents/Obsidian Vault` and brings 232 notes across — the clippings, the
WIKI pages, and the 1,051 `[[wiki links]]` between them, which become real
connections rather than text.

It arrives as: 111 WIKI pages in **Kept**, 121 clippings in **Inbox**, 215 tags,
and dates taken from the vault's own records rather than from today — so the
oldest thing in the library is from 2019, not from the day it was imported.

The vault is **read and left alone**: nothing is moved, changed or deleted, and
the path of every original is recorded. Folders do not come with it — a folder
name survives as a tag at most, because the filing is what made the vault stop
working in the first place.

Two things worth knowing before the first run:

- **Why arrives empty.** Only 12 notes record why they were kept, and a site's
  own blurb is not a reason. The rest come in blank, for you to fill in on the
  ones that matter.
- **It can be undone.** Every imported item's id begins `vault-`, so
  `docs/undo-import.sql` takes the whole import back out in one statement.
  Running the import again is harmless: anything already there is left exactly
  as it is, your edits included.

The button only appears when the app is running on your own machine. A browser is
never told where on disk a file lives, so importing a folder needs the local
server — and the deployed copy refuses to read anyone's disk.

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

62 tests, no dependencies. The extractor is run against real pages saved from
Substack, Access to Insight and SuttaCentral; the vault importer against a
throwaway vault built in the temp folder.

## How it is built

No dependencies, no build step, nothing to install — the same rule as the Wiki
Clipper, and for the same reason: every file can be read as it is.

```
index.html  app.js  style.css   the whole interface
config.js                        which Supabase project to talk to
schema.sql                       the tables, search and security rules
api/extract.js                   fetches a page and pulls the article out of it
api/scan.js                      reads the Obsidian vault off this machine's disk
lib/html.js                      a small HTML parser
lib/readable.js                  finds the article, strips the furniture
lib/markdown.js                  turns what it finds into Markdown
lib/frontmatter.js               reads an Obsidian note's header
lib/vault.js                     turns a vault folder into items, tags and links
dev.js                           local server, stands in for Vercel
test/                            node --test, no framework
docs/spec.md                     what this is and why, in full
docs/undo-import.sql             taking an import back out
```

The browser writes to Supabase directly. Row level security decides what may be
written, so there is no server to trust and no secret key anywhere in the repo.
The two server-side pieces exist only because a browser is not allowed to do
those things itself: `api/extract` fetches another site's page, and `api/scan`
reads a folder off this machine. Neither holds a key, and `api/scan` only ever
reads — the writing is done by the signed-in browser, the same way a save by
hand is.
