# Key decisions, and the vault import

Why this is built the way it is — including the phase 2 import, kept as history.

## How AI is allowed to work here (2026-12-15) — read this before building any of phase 5

Her words, which are the whole reason the vault failed: *"i am leaning more
towards asking more specific things when i need them… i am just not sure how to
use ai to make my library into a smart second brain. i feel like i still need to
figure that out."*

**The rule, agreed:**

> AI at save time does only cheap things — a title, suggested tags, a clean
> extraction. AI at ask time does the expensive things — summarise, compare,
> connect. **Nothing in between.** No digesting on a schedule, no pages written
> in advance.

> **One exception, 2026-12-19, and it is hers.** *"when a file is upload, i
> want the option to as for ai summery of the file content."* **Summarise this
> PDF** sits on the write screen, which is save time, and summarising is the
> expensive kind. It was built because the rule's reason survives it: **nothing
> runs by itself.** The offer is a line of grey text that does nothing until she
> clicks it, which is a pull with the button in a new place, not a push. The
> test for anything else that wants to live here is the same one: does it wait
> to be asked? `docs/notes/writing.md`.

The vault was a **push** pipeline: saving triggered work, the work produced a
WIKI page, and the page then sat there needing to be read. Output arrived on a
schedule set by *saving*, not by *needing* — 111 pages answering questions
nobody had asked. Push makes inventory, and inventory makes guilt. What she
wants instead is a **pull** query: *"please check, summarise, analyse and show
me all I have about topic X"*, which costs nothing when idle, is shaped by the
actual question, and cannot go stale.

The sharper reason, worth keeping: **the value of a saved item is not knowable
at save time.** You find out what a thing was worth when you come back for it.
Digesting on save spends effort at the moment you have the least information
about what matters.

**Where the AI will live: the search page, not the home page.** The capability
she described is mostly retrieval, and retrieval already works in both
languages. What is missing is one button on the results page that says *make
something of these*. **The home page stays a reading page and never grows an AI
anything.**

**How to find out the rest, agreed instead of building:** for the next two or
three weeks, every time she wishes the library would do something, she saves it
as a thought tagged `ask`. Ten of those and the feature designs itself out of
real wishes. **Do not design phase 5 from first principles before those exist.**

**One fact, not an argument:** the 1,051 connections came out of the 111 AI
pages' `[[links]]`, so the pages and the link graph were tied together.
**Confirmed when they were deleted — the connection count went to zero**, so
not one of them was between two of her own saves. Phase 5 starts from her
highlights and her writing, not from a link graph.

### Asking about a PDF you have already summarised (built and working, 2026-12-26)

Her words: *"i've now uploaded a pdf and got a good summerise of it, however, i
still would like to explore issues in the same text and context, i have
questions i would like to clarify. i want to be able to continue the
conversation without changing context."*

**This is the pull query the rule above was written for**, arriving a week
early and about one document rather than a search. It is the first thing in the
app that is a *conversation* rather than a single answer, and it passes the
test the exception above sets: the offer is a grey line on the reading page
that does nothing until she clicks it.

It also answers a question she asked on 2026-12-19 and nobody answered then:
*"not sure if the best approach would be to add ai chat there or send myself to
actaully read the article."* The reading page got the link to the paper that
day — `openItem` has the note. **The chat half is this.** Both, in the end: the
paper is still one click away above the conversation.

**The shape, agreed with her:**

- A quiet **Ask about this PDF** on the reading page. Nothing runs until she
  clicks it, exactly like *Summarise this PDF* on the write screen.
- The conversation opens **in the same view**. The title, her summary and her
  reason stay above it; she never leaves the page. That is the whole request —
  *"without changing context"* is about her attention as much as the model's.
- `api/ask.js`, a sibling of `api/summarise.js`: it fetches the PDF with **her
  own token**, same as the summary does, and sends the paper plus her summary
  plus her reason plus the conversation so far.
- **Sonnet, not Opus.** The summary is the product and earns Opus; a follow-up
  question about a document already summarised is an easier job.
- `cache_control: { type: 'ephemeral' }` on the document block. The PDF is
  re-sent every turn — that is what "the same context" costs — and a cached
  read is a tenth of the price. **Without it the fifth question costs what the
  first did**, and the feature is not worth having.

**Her three decisions, 2026-12-26:**

1. **The transcript is saved as a "Later thought."** Offered its own table kept
   apart from her writing, she chose the notes list. **So `notes` gets a
   `source` column** — null means hers, `'ai'` marks a transcript. The column
   is not decoration: phase 5 is meant to read her notes *as hers*, and
   without it a transcript is indistinguishable from something she typed. It is
   the small `AI` in the margin she settled on 2026-12-15, in a second place.
2. **PDFs now, clipped articles later.** The panel will take a web clipping
   with almost no extra work; only the context sent changes. *Done the same
   day; `docs/notes/writing.md`, last section.*
3. **She is writing it**, with the steps rather than the code.

**Built, shipped and confirmed by her the same day** — *"ok, it works."* The
first conversation with a paper happened on the live site on 2026-12-26, signed
in, hours after she asked for it. **Every part of it ran that day**, including
*Keep as a thought* — and then the kept transcript was highlighted, which is
what sent the next piece of work off (`docs/notes/reading-and-editing.md`, "A
note can be highlighted").

What was built: `api/ask.js`, the panel
under the body in the reader, `notes.source`, and 21 tests that stub the
network — so the suite still costs nothing and still needs no key. What is not
done: `schema.sql` has the column but **Supabase does not until she runs it**,
and nothing is pushed. **None of it can be tried locally** — `dev.js` loads no
key, so `api/ask.js` returns *no key set on the server* on `127.0.0.1` forever,
exactly as the categoriser does.

**Three things worth knowing before changing it:**

- **The thread lives in `state.chat` and nowhere else.** Leaving the item throws
  it away, which is what *Keep as a thought* exists to prevent. Closing the
  panel does not — she can shut it, read a paragraph again, and open it where
  she left off, which is the whole reason this is on the reading page rather
  than a screen of its own.
- **One conversation is one note.** Keeping it twice rewrites the same row
  instead of storing everything said before a second time; `state.chat.noteId`
  is how it knows.
- **A question that was not answered goes back in the field.** It is hers and
  she typed it. Leaving it in the thread above a red line would mean retyping
  it, and `api/ask.js` would refuse the thread anyway — it requires a question
  at the end, not an unanswered one.

**The first bug, found before she ever saw it:** `openAsk` hides the offer, and
nothing put it back, so a second PDF opened after a conversation on the first
showed no way in at all. `showAsk` now resets every control the item before it
could have changed. Written down because the shape of it will recur: **a panel
that hides its own way in has to be reset by whatever opens the next item**,
and `openItem` is the only thing that knows an item changed.


## Key decisions

**Who wrote a page is a tag, not a column.** A `made_by` column, an importer rule
that sets it and a test to protect that rule were planned and dropped: all of
that machinery only pays off if the import keeps running, and it will not.
**The library replaces the vault, it does not mirror it — there are no further
imports** (her words, 2026-12-15: *"there will be no more importing — this
library will replace the wiki which in any case did not serve me well, we don't
need to copy it"*). So the fact lives as the `claude-written` tag, which already
shows on a card, already filters when clicked, and can be renamed or deleted in
the app. **Do not add the column, and do not build anything that assumes another
import.**

**The importer was removed, 2026-12-15**, at her word: *"please remove Import
vault, this is done, not a feature"*, and then the reason behind it — *"i
stopped using the vault some time ago, it did not work for me, i don't like
Obsidian views and such and found no value in the wiki. i am trying again in a
different approach."* Gone: the button, the import panel and its styles, ~253
lines of `app.js`, `api/scan.js`, `lib/vault.js`, `lib/frontmatter.js` and
`test/vault.test.js`. Kept: `docs/undo-import.sql`, and one test rescued into
`test/config.test.js` — the Supabase key may never be written down twice, which
is the bug that cost an hour and has nothing to do with vaults. All of it is in
the git history. **Do not offer to bring it back.**

**It stays a web app. Asked and settled 2026-12-15**, as planning rather than
building. The case *for* a native app is really one argument — the iOS share
sheet, the one thing web cannot do, and capture friction is what kills a
save-anything tool — plus one unknown: whether reading on mobile web actually
annoys her. The case against is several, and the important ones are the reasons
this project has survived where the vault and the clipper did not: no
dependencies and no build step, a change seen a minute after it is written
rather than days after review, one codebase, and a **portfolio that is a link a
recruiter can click** rather than an app they would have to install. It would
also split phase 5, which exists because the diary and the library share one
Supabase.

**What would change it is evidence, not argument.** The phone has never been
tested, not once. Use it there first. If *capture* is the pain, an iOS Shortcut
posting to a save endpoint buys the share sheet with no app and no new stack.
If *reading* is the pain, that is when a native app becomes a real
conversation. Until one of those is true, do not start one.

**Splitting the library into its own Supabase project — asked and settled,
2026-12-16: no, keep it as it is.** She raised it herself (*"i am starting to
think that building this new product in the same project was a mistake, it's
adding so much noise"*), and the argument went back and forth before one fact
closed it, which is not about tidiness:

- **The free plan allows 2 active projects and she has 2** — the `diary`
  project, which the library shares, and `expenses`, which has its own. A third
  means paying or pausing one. *Expenses having its own project is inferred from
  its repo (its own `schema.sql`, its `config.js` the one file not committed),
  not read off the dashboard — confirm it there before relying on it.*

**The cost of moving was never the reason, and the claim that it was is on
record as wrong.** The counts, taken that day: **5 items saved since the library
existed, all 5 with a reason, 1 highlight, 237 rows in all with 114 hidden.** So
the move would have been **six rows** — not the 232 items, 1,051 connections
and 215 tags that were argued against it. Her correction, which is the rule to
keep: *"moving only what is needed, not the wiki, not the connection"* — the
111 AI pages and the links derived from them would simply not have come.

**And the assumption underneath it, which was mine and is wrong: the library is
not going to replace the diary.** Her words: *"i dont want to decide anything
about the diary before bringing this product to a state that adds value to me"*,
and *"if i like the new product — i will start using it as diary as well"* is a
**condition, not a plan**. Nothing is ever migrated backwards either: *"i care
less about the past and more about the future."* **Do not design anything that
assumes the two converge, and do not reopen the database question** until the
library is worth using on its own.

**What the real worry actually needs is an export** — her writing exists in one
hosted database she cannot read without SQL, and there is no way to get it out
of either app. That protects her against every version of this, including a
mistake of ours, and it is an afternoon. A separate project only pretended to.

**And a warning about that count of 5, because it was misread the same day.**
It was offered as evidence that saving costs too much. It is not evidence of
anything. **The library is three days old and not finished**, and those three
days were spent building it, not using it — her correction: *"i did not start
yet to use the library because it's not ready yet, it did not exist 3 days
ago."* The number sized the move and nothing else. **There is no usage data for
this product and there will not be until it is ready**, so do not reason about
her behaviour from these counts. The case for the write view rests on the
comparison with the diary — a composer that asks nothing against a panel that
asks for five things — which is a design argument and needs no numbers.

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

### Phase 2 — importing the vault

*History, kept for the reasoning. The importer itself was removed on
2026-12-15 and the files named below (`/api/scan`, `lib/vault.js`,
`lib/frontmatter.js`) no longer exist — only the 232 items it brought in do.*

**Only the vault.** Downloads was surveyed and dropped: 113 files, and roughly a
third of it is passport scans, an ID card, an apartment contract, insurance
forms and a decade of invoices. Her words were "it's full of temp stuff". A
library of things worth keeping is not where identity documents go, and building
a classifier to tell them apart would have rebuilt the clipper's `rules.json` —
the exact ~370 lines this project exists to avoid. The survey is kept in the git
history; do not redo it.

**Ids are derived from the path inside the vault**, so the import is safe to run
twice and can be undone in one statement (`docs/undo-import.sql`). This is not a
nicety. A first run over 260 notes will be wrong about something, and the way
that gets fixed is editing the mapping and running it again. Anything already
imported is left completely alone on a re-run, her later edits included.

**The local server reads, the browser writes.** `/api/scan` hands back JSON and
can do nothing else: no password, no key, no write path. The browser is already
signed in and inserts the rows itself, exactly as it does when she saves a page
by hand. `/api/scan` refuses any request that did not arrive on 127.0.0.1, and
refuses outright when `VERCEL` is set — the file deploys whether or not it does
anything, so the refusal is written down rather than assumed.

**A title comes from the frontmatter, then the body's first heading, then the
filename — in that order, and the heading is guarded.** Most WIKI pages carry no
`title:`, so without the heading 75 of them read as `rob-burbea-freedom-from-\
fear-and-anxiety` instead of "Freedom from Fear and Anxiety — Rob Burbea". But
taking the heading blindly is worse than the filename: some pages open with a
date and some with a bare URL, so `Mindstorms` would have become
`*December 1, 2004*`. Anything that does not read like a title is refused.
A plain filename beats a wrong guess — the clipper's lesson, again.

**`why` is left empty on import, deliberately.** Only 12 of 260 notes record why
they were kept. A clipping's `description:` is the site's own blurb, and writing
that into the one field the whole library is built around would hollow it out.
Blank is honest.

**Her WIKI pages arrive as `kept`, everything else as `inbox`.** She already
decided each WIKI page was worth writing; the clippings have never been reviewed.

*Wrong, corrected 2026-12-15: she had read and tagged the clippings. The split
was really the AI's pages vs her own saves, which is what the tabs now say.*

**Connections are shown in the reader**, grouped as "Links to" and "Linked
from", each one clickable. Until this they were imported and then invisible —
1,051 rows nothing displayed. Following one can reach an item the current
search or tag filter excluded, so `openItem` falls back to fetching by id.

**A card shows when a thing was *written*, not only when it was saved.** 62 of
the 232 carry a published date and those reach back to **2019**, while every
saved date starts in August 2026 when the vault did. Showing only the saved
date made a 2019 essay look like last month's. Both are labelled — "Written
Aug 2, 2025" or "Saved Oct 8, 2026" — because an unlabelled date here would be
a quiet lie about which one it is.

**Her `[[wiki links]]` become rows in `links`** — `made_by: 'me'`, `accepted: true`;
her own connections are not proposals to be judged. 1,051 of them. This matters
more than it looks: phase 5's AI now starts from her own thinking instead of a
blank page.

**A bare `[[link]]` resolves to the WIKI page, not the raw clipping.** 54
basenames appear twice and 44 of those are a WIKI page beside the clipping it
was written from. The vault's own convention settles it — WIKI pages link to
each other by bare name and cite their source by full path
(`Raw: [[raw/Work-PM-AI/…]]`). Without this rule 425 links went unresolved.

**Folder names survive as tags, and only the ones that say something.** `raw`,
`clippings`, `items`, `import` and `hebrew` are containers and are dropped;
`buddhism`, `literature`, `wiki` and the rest are kept. `clippings` as a tag is
dropped for the same reason — every clipping has it.

**Dates come from the vault's own `created:`, not from today**, so the library
lines up with the diary week by week. That is the whole point of sharing a
Supabase project.

**Nothing in the vault is written to.** It is read, and `file_path` records where
each original still is.

**The raw → WIKI two-step is ending; do not build on it.** The vault's method
was: clip into `raw/`, then write a page in `WIKI/` about it. 49 pages carry a
clipping's filename, and in none of those 49 is the text the same — the clipping
is the article, the page is what she made of it. Pairing them in the importer
was built and then **deliberately backed out**, at her word: *"i wont keep this
process, we will create a new one for this — i wont support both."* The 49 pairs
are history, not a workflow. **Ask her what the new process is before building
anything that assumes the old one.** This is the open question for phase 4.

**A card shows the folder it came from, and a tag filters.** Labelling 111 WIKI
pages "Thought" told her nothing, so the line above a title now reads `WIKI` or
`BUDDHISM · DHAMMATALKS.ORG` — provenance, the same job the hostname does for a
clipped page. Nothing groups or filters by it.

**Clicking a tag filters; this is not the folder tree coming back.** She named
her categories — pm, buddhism, literature, research — and the numbers settled
how to reach them:

| | As a folder | As a tag |
|---|---|---|
| buddhism | 48 | **102** |
| pm | 16 | **34** |
| literature | 10 | **23** |

The tag wins every time, because her WIKI pages are *tagged* `buddhism` while
sitting in `WIKI/` — one page per idea, not one folder per subject. A tag says
what something is about; a folder says where it happened to be put. One item
carries several tags, nothing is ever required to have one, and there is no
tree. That is what makes this a filter and not the thing that killed the vault.

**Renaming a tag is also how two become one.** Her vault grew `work-pm` and
`work-pm-ai` for the same subject, so clicking either missed half of it. Rather
than a synonym table guessing which names mean the same thing, renaming one to
the other joins them: if the new name exists the items move onto it, otherwise
it is simply a rename. One action, both jobs. The old tag row is dropped last,
after everything is safely on the new one, and no item ever loses a label.

Done for real, both at her word: `work-pm-ai` → `work-pm` (18 + 16 = 34) and
`thai-forest-tradition` → `thai-forest` (1 + 1 = 2). Nothing lost, nothing
added, 217 tags down to 215.

Five other pairs look similar but are **not** merges and must not be merged
without asking her — `israel` / `israel-gaza-war`, `teaching` /
`teaching-prep`, `facebook` / `facebook-post`, `israel` / `israel-berlin`,
`work` / `work-pm`. Each is a different subject, not two names for one. A
shared prefix is not evidence; that is exactly the guess this project keeps
refusing to make.
