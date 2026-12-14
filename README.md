# Library

**Live:** https://library-beta-beryl.vercel.app

A place to save things worth keeping, and — more to the point — *why* I kept them.

Bookmarks hold a URL and nothing else. Keep holds a note and loses the thing. An
Obsidian vault made every save a filing decision, which is the reason it stopped
getting used. This holds the thing and the thinking about it, together, and never
asks where to file anything.

## What it does today (phase 1)

- **Save a web page.** Paste an address; the page is fetched, stripped of menus
  and share buttons, and stored as Markdown. Links rot — a snapshot does not.
- **Save a file.** PDF, image, text or Markdown. Small files are uploaded; large
  ones stay on disk and only the record is kept.
- **Save a thought.** Something with no source but worth writing down.
- **Say why.** The one field that matters, and the only one ever asked for.
- **Find it again.** Full-text search across every title, every *why* and the full
  text of every saved page — in English and Hebrew.
- **Inbox, Kept, Archived.** An unreviewed save is not a failure, it is an inbox.

Tags exist and are never required.

## Not yet

Highlighting (phase 3), the browser clipper (phase 4), AI connections (phase 5).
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

28 tests, no dependencies, run against real pages saved from Substack, Access to
Insight and SuttaCentral.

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
```

The browser writes to Supabase directly. Row level security decides what may be
written, so there is no server to trust and no secret key anywhere in the repo.
The one server-side piece is `api/extract`, which exists only because a browser is
not allowed to fetch another site's page.
