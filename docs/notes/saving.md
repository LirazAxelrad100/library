# Saving, and why the browser now holds the first copy

Built 2026-12-16, as step 1 of the write view. `store.js`, `test/store.test.js`,
and the `changeItem` / `flush` / `showSync` block at the top of `app.js`.

## Why this exists at all

Until now every change went straight to Supabase and nothing stayed in the
browser. That was the right shape while saving was a button pressed once.

The write view, agreed with her the same day, has **no Save button**: writing
saves itself and the piece moves up into the stream when she stops, which is the
diary's arrangement and the one she has lived in for three months. Typing
straight at a network is the wrong shape for that — a save every two seconds,
every one of them able to fail, and nothing left on the machine when one does.

So the browser became the first copy and Supabase the second. **No schema change
was needed:** `items` was already built for it — ids are made in the browser,
every row carries `updated_at`, and a delete is a tombstone. The policy is
`for all`, so an upsert may both insert and update.

## What is kept, and what is not

| | |
|---|---|
| `library.cards.v1` | the last good answer from the server, so the stream draws instantly and still draws with no signal. No `body`, same as `CARD_COLUMNS` |
| `library.queue.v1` | changes that have not reached the server. **The only copy of her words**, so this is what the file protects. May carry `body` |

**Only `items`.** Notes, tags, highlights and files stay direct calls, because
nothing writes to them while she types. Every `items` write goes through
`changeItem`; the one exception is the first insert in `save()`, which the write
view replaces and which is followed immediately by a reload, so it cannot leave
the cache stale. **Do not add a second route.** Two ways of writing one table is
the bug that would be impossible to find later.

## The two ways a queue like this loses writing

Both are tested, because neither is visible when it happens.

1. **Dropping a change because an older copy of it arrived.** A keystroke landing
   while an upsert is in the air would otherwise be thrown away by the response
   to the earlier one — at exactly the moment the connection is slowest, which is
   when she would least believe the app. Every queued row carries a `_seq`, and
   `settle` only drops a row whose `_seq` is still the one that was sent.
2. **Dropping it because the disk was full of things that did not matter.**
   localStorage is a few megabytes and a long snapshot she is editing is a real
   share of one. If it fills, the **cards** go — one fetch away from being
   back — and the queue is written again into the room that frees.

## The bug that was nearly shipped, 2026-12-16

`change()` stamped `created_at: now()` onto any id it had not seen before. For a
brand new item that is a default; **for an item that already exists it is a
lie.** One edit to the `why` of a page saved in August would have moved it to the
top of the stream and overwritten its real saved date in the table.

It was found by running the store in the browser and printing the view — not by
the tests, which did not have a case for editing something old. Two tests now
do. `created_at` is never invented in `store.js`: only whoever creates an item
knows when it was created, so only they may pass it.

Worth keeping as the general shape: **a default that is correct for a new thing
can be destructive for an old one.**

## The bug that did ship, and was caught on her first real edit

The queue sent every change as `db.from('items').upsert(row)`. It looked right,
the tests passed, and the first test she ran — changing a `why` — appeared to
work. The second, two lines typed into a page, did not: the lines stayed in the
browser and the pill sat at `↑ 1`.

**An upsert has to be able to insert.** So Postgres checks the whole proposed row
against the table's constraints *before* it looks for the conflict that would
turn the statement into an update. A patch carrying `title` and `body` has no
`kind`, and `kind` is the one column in `items` that is `not null` with no
default, so the statement was refused outright. Nothing was lost — the queue did
its job and held her words — but nothing went up either.

Now `sendRow` **updates what is there**, asks PostgREST which rows it changed
(`.select('id')`), and only treats the row as new, and inserts it, if the update
matched nothing. An insert is the one case that always carries a `kind`, because
whoever creates an item knows what it is.

Two things worth keeping from this:

- **A convenience that does two jobs does neither.** `upsert` reads as "save
  this", and the two statements underneath it have different requirements.
- **The tests could not have caught it and still cannot.** Everything in
  `store.test.js` is the queue's own logic; what failed was the one line that
  talks to Postgres, and there is no Postgres in `node --test`. The check that
  found it was her, editing one real item. Keep that step: a green suite here
  says the queue is right, never that a write lands.

Since then the pill also carries what the server last refused, in its tooltip, so
a count that will not go down can be asked instead of guessed at.

## The third copy, found by her 2026-12-20

**She deleted something and it stayed on the screen.** On the live site and on
the phone. It went when the page was reloaded, which read as the delete having
worked on the second try.

Nothing was wrong with the delete. The row left the table, its tags and
highlights with it, and the queue was emptied. What stayed was a picture of it.

A row is held in **three** places in this app, and this note had only ever
counted two of them:

1. `store.queue()` — what is waiting to go up.
2. `store.cards()` — the cache a cold start reads. **This one has always
   filtered `deleted` out**, which is why the claim below about a tombstone
   leaving the stream at once was both true and useless: it was true of the
   cache, and the stream was not reading the cache.
3. **`state.items` in `app.js`** — what `renderList()` actually draws. Nothing
   filtered `deleted` out of this one. `changeItem` wrote `deleted: true` onto
   the row and left it in the array, so the redraw that followed drew it again.

`changeItem` now takes the row out of `state.items` rather than flagging it.
Both callers are covered by that one change — the bin on a stream entry and the
reader — which is the whole point of having one place where an item changes.
It also quietly fixed something she had not hit yet: the duplicate-URL check at
`takeClip` reads the same array, so saving a page she had deleted would have
been refused as already saved.

**The lesson is not about delete.** It is that "one place where an item
changes" was doing its job and still was not enough, because the places it
keeps in step have to be *all* of them. Three copies were listed in the comment
above `changeItem` from the day it was written; the one that draws the page was
the one that got a flag instead of a removal.

**And: a test that passes against the cache says nothing about the screen.**
`store.cards()` had a passing test for exactly this behaviour. The bug was two
files away.

## Known, accepted

- **A patch for a row the server does not have cannot be inserted.** If an item
  were deleted on another device while a change to it sat in the queue, the
  insert would be refused for want of a `kind`. The row stays queued and the
  count stays at `1`, with the reason in the pill's tooltip. That is deliberate:
  a number that will not go down is a visible fault, and quietly throwing her
  words away is the other kind.
- **Search still needs the network.** `search_items` is a server function and
  the cache has no `body` to search. The stream works offline; search does not.
  Offline search is the diary's trick and can be copied later if she wants it.
- **Signing out clears both keys.** Nothing of hers stays on a machine she has
  signed out of.

## What has been checked

- `npm test` — 53 tests, 11 of them this layer's.
- In a real browser against real `localStorage`: the view overlays queued changes
  onto cards, ~~a tombstone leaves the stream at once~~ — **true of
  `store.cards()` only, and the stream was not reading it; see "The third copy"
  above, found by her on 2026-12-20** — an old item keeps its date
  and its place, a change made mid-flush survives settling, and the indicator
  reads `↑ 1`, `Offline`, `Offline · 1`, or nothing.
- ~~**Not checked signed in.**~~ **Checked by her the same day, and it works.**
  Claude has no password for the account and does not type one, so for about an
  hour this layer had never made a real round trip. She then ran both tests on
  localhost: changing a `why` showed `↑ 1` and cleared, and with the wifi off her
  text survived a reload and went up by itself when the connection came back. So
  the upsert, the queue, the cold start from a real cache and the indicator are
  all confirmed against the real database.
- **The offline test only works on localhost.** With no connection the Vercel
  site cannot serve the page at all — there is no offline copy of the app, only
  of her writing. Worth knowing before anyone reads a blank live site as this
  layer failing. A service worker would fix it and is not planned.
