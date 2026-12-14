# Library — working notes

Notes for Claude (and for me) on how this is built and why.
Short by design — the README is the user-facing doc, `docs/spec.md` is the plan,
this is the decisions.

## What it is

A place to save web pages, PDFs, images and thoughts, each with the reason it was
saved. Replaces bookmarks, Google Keep and an Obsidian vault.

Live: https://library-beta-beryl.vercel.app
Repo: https://github.com/LirazAxelrad100/library (public)
Supabase: the **diary's** project, `adytbgjgsncylyxzonmk` — same account, same
password. There is no separate login for the library.

## Status — 2026-12-14

Phase 1 is built, tested, committed, pushed and deployed.

**Verified working:**

- End to end against the real database, locally: a Yahoo Finance article saved
  with title, author, date, a 668-word Markdown snapshot and its *why*, then
  found again by full-text search on both a single word and a phrase.
- All five tables exist in Supabase with row level security on, confirmed over
  REST from outside the browser.
- `npm test` — 31 tests, passing.
- The extractor against all 51 saved pages in her Downloads: 50 extract cleanly;
  the 51st is literally `<p></p>`, an empty draft.
- The live deploy serves every file, `/api/extract` runs there and refuses
  unauthenticated calls (401), and only the publishable key is shipped — checked
  because the repo is public.
- The live sign-in screen loads.

**Not yet verified — start here:**

- **Nothing has been saved through the live site.** Only locally. A 200 from
  Vercel means the files are served, not that the app works; that distinction
  cost an hour today (see the Supabase note below). The first job next session is
  to sign in at the live URL and save something.
- Never opened on a phone, which is half the reason it is hosted at all.
- File upload has never been exercised: no PDF or image has been through it, and
  the `originals` storage bucket has never had anything put in it.
- Tags work in code but have never been used on a real item.

## Picking this up again

1. `cd ~/Documents/projects/library && npm run dev` → http://127.0.0.1:4242
   (or just use the live URL; both talk to the same database).
2. Sign in with the **diary's** email and password. If it is forgotten again:
   Chrome's saved passwords under `liraz-diary.vercel.app`, or reset it in
   Supabase → Authentication → Users.
3. `npm test` before and after any change to `lib/` or `api/`.
4. The next real piece of work is **phase 2** (see `docs/spec.md`): drain
   Downloads — 179 files, 294 MB, 138 of them touched in the last 90 days — and
   import the Obsidian vault flattened. It needs a small local importer, because
   a browser is never told where on disk a file actually lives. That is the same
   reason the clipper has a local helper.

## Key decisions

**Same Supabase project as the diary.** This is the reason the library is hosted
rather than local. The diary's `entries` and the library's `items` sit in one
project under one account, so phase 5 can ask "what did I save the week I wrote
this?" without building a bridge between two databases. Signing in here is
signing in with the diary's account.

**Thinking in Supabase, heavy bytes on disk.** Records, the *why*, the extracted
text and (later) highlights always go to Supabase; they are small. Originals only
go up if under 5 MB. Downloads alone is 294 MB against a free tier of 1 GB, and
one PDF in it is 70 MB. The trade, accepted knowingly: on a phone you see your
notes and highlights but not a large original.

**No manual organisation, anywhere.** Not reduced — removed. Two attempts proved
it: the vault made every save a filing decision and went unused, and the clipper
spent ~370 lines sorting into four folders that were never opened. So the *why*
is the only field ever asked for, tags are suggested and never required, and
organisation is derived (search now, AI links later). **Do not add a folder tree,
and do not make tags compulsory.** That is the whole lesson of this project.

**Snapshots, not links.** A saved page is stored as Markdown. Links rot, and you
cannot highlight a link. The snapshot is also what phase 3 anchors highlights into.

**Highlights will keep their quote, not just a position** (phase 3, in the spec).
Positions break when a document is re-extracted; the quote never does.

**No dependencies, no build step.** Same rule as the clipper. Node 24's built-in
test runner, hand-written HTML parser and Markdown converter.

**The extractor had to be rewritten, not ported.** The clipper's 527 lines are
good but DOM-dependent (`document`, `querySelectorAll`), and a Vercel function has
no DOM. Porting would have meant adding jsdom. So `lib/` is a fresh pure-Node
implementation that **reuses the clipper's junk patterns and content selectors
verbatim** — that tuning is the valuable part. The extension's version is still
the better path for login-walled and JavaScript-built pages, which is phase 4.

**The browser writes to Supabase directly.** RLS decides what may be written, so
no secret key exists anywhere in the repo and there is no server to trust.

## Bugs found while building, and what they taught

Each of these is covered by a test now.

- **Content with no wrapper was invisible.** Two of her own Substack posts came
  back with zero words: the post body sits at the top level, and the only `<div>`
  on the page was a subscribe widget, so the widget won the scoring. Fixed by
  scoring the root and body as candidates too, and by **cleaning before choosing**
  rather than after.
- **`<h1>` is not the title.** An Access to Insight sutta was named "Notes",
  because its only `<h1>` belongs to the footnotes section. `<title>` now comes
  before `<h1>`; `<h1>` stays as the fallback for fragments, which have no
  `<title>`.
- **A JavaScript shell is not an article.** SuttaCentral answers a server-side
  fetch with "unsupported browser" — 39 words of real text, so no word count
  catches it. Now detected by phrase and reported honestly instead of saved.
- **`[hidden]` loses to a class that sets `display`.** `.gate { display: grid }`
  beat the browser's own `[hidden]` rule, so the sign-in overlay would have
  covered the app forever after signing in. `[hidden] { display: none !important }`
  is now in `style.css` — do not remove it, every panel depends on it.

## Running SQL in Supabase — read this before the next schema change

**Supabase shows a confirmation dialog for anything it reads as destructive**
("Potential issue detected"), and the script does **not** run until you click
"Run query" in it. The word `drop` anywhere is enough to trigger it, including
`drop policy if exists`.

This cost an hour. The schema appeared to run and reported
`Success. No rows returned`, while nothing had been created. Two lessons, both
now built into `schema.sql`:

- **"Success" means "no error", not "it did what you wanted".** A file of only
  comments reports success. So the schema now **ends with a `select`** that lists
  the tables it created — the result is a visible six-row table, which cannot be
  confused with having done nothing.
- **The schema is safe to re-run** (`if not exists`, `drop policy if exists`,
  `create or replace`), so when in doubt, run it again.

## Things to avoid

- **Do not add folders, and do not make tags required.** See above.
- Do not put a secret key in `config.js`. Publishable key only.
- Do not let the list query fetch `body` — a few hundred snapshots is megabytes
  of text that nothing is reading. `CARD_COLUMNS` in `app.js` exists for this.
- The snapshot body is arbitrary content from the open web. It is escaped before
  rendering and link hrefs are checked. Keep it that way.
- `clean()` must run before `findContent()`, never after.

## Next up

1. Push to GitHub and deploy to Vercel.
3. Phase 2 — drain Downloads (179 files, 138 touched in the last 90 days) and
   import the Obsidian vault flattened. Needs a local importer, because a browser
   is never told where on disk a file actually lives.
