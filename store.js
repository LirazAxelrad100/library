/* The library, kept in the browser first.
 *
 * Until now every change went straight to Supabase and nothing was kept here.
 * That was fine while saving was a button you pressed once. The write view
 * saves while you type, and typing over a network is the wrong shape: a save
 * every two seconds, each one able to fail, and nothing left on the machine if
 * one does. So the browser becomes the first copy and Supabase the second.
 *
 * This is the diary's arrangement, which has held for three months of real
 * writing. The `items` table was already built for it — ids are made in the
 * browser, every row carries `updated_at`, and a delete is a tombstone — so
 * there is no schema change here, only a layer the app did not have.
 *
 * Two things are kept:
 *
 *   cards  the last good answer from the server, so the stream draws instantly
 *          and still draws with no signal. No `body` — see CARD_COLUMNS.
 *   queue  changes that have not reached the server yet. These are the only
 *          copy of her words, so they are what this file protects. A queued
 *          row may carry `body`, because the write view edits it.
 *
 * What is NOT here: notes, tags, highlights and files. Nothing writes to those
 * while she types, so they stay direct calls. Mixing the two for `items` is
 * the bug that would be impossible to find later, which is why every `items`
 * write now comes through here and none goes round it.
 *
 * No DOM, no network, no globals: storage and the clock are passed in, so the
 * whole thing runs under `node --test`.
 */

'use strict';

(function (root) {
  const CARDS = 'library.cards.v1';
  const QUEUE = 'library.queue.v1';

  /* Fields the server owns and we must never send back. `fts` is generated,
   * and `_seq` is ours (below). Sending either makes PostgREST reject the row,
   * which would stall the whole queue behind one bad entry. */
  const NOT_OURS = ['fts', '_seq'];

  /* When she last edited a row, or '' if she has not since saving it.
   *
   * `updated_at` alone does not say that, for three reasons:
   *
   * - **The import.** It kept the vault's own date in `created_at` and left its
   *   own moment in `updated_at`, and the bulk re-read of 2026-12-16 stamped the
   *   clippings again. All 121 would jump to the top at once.
   * - **Looking.** Until 2026-12-30, opening an item to write in it and pressing
   *   Back stamped it with nothing changed. Her rule: only a saved change is an
   *   edit. Those stamps cannot be told from real ones, so nothing before
   *   `HER_EDITS_FROM`, the day that was fixed, counts.
   * - **The first save.** An autosave lands seconds after a thing is created,
   *   and that is still saving it. Three minutes, then it is an edit.
   */
  const HER_EDITS_FROM = Date.parse('2026-12-30T12:52:00Z');
  const FIRST_SAVE_MS = 3 * 60 * 1000;

  function editedAt(row) {
    if (!row || !row.updated_at || !row.created_at) return '';
    const edited = Date.parse(row.updated_at);
    if (!(edited >= HER_EDITS_FROM)) return '';
    return edited - Date.parse(row.created_at) > FIRST_SAVE_MS ? row.updated_at : '';
  }

  /* The date that puts a row in its place on the time line: the last edit, or
   * when it was saved. A row queued before the server has ever seen it may have
   * no `created_at` yet, so `updated_at` stands in until it comes back. */
  function placeOf(row) {
    return editedAt(row) || row.created_at || row.updated_at || '';
  }

  /** Newest first, by `placeOf`. The one order the time line has. */
  function byPlace(a, b) {
    return (Date.parse(placeOf(b)) || 0) - (Date.parse(placeOf(a)) || 0);
  }

  function parse(raw, fallback) {
    if (!raw) return fallback;
    try {
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : fallback;
    } catch {
      // A half-written or hand-edited key. Starting empty costs one fetch;
      // throwing here would stop the app from opening at all.
      return fallback;
    }
  }

  function makeStore(storage, clock) {
    const now = clock || (() => new Date().toISOString());
    let seq = 0;                 // only ever goes up, within one page load

    const readCards = () => {
      const value = parse(storage.getItem(CARDS), []);
      return Array.isArray(value) ? value : [];
    };
    const readQueue = () => parse(storage.getItem(QUEUE), {});

    /* The queue matters more than the cards.
     *
     * localStorage is a few megabytes and a long snapshot she is editing can be
     * a sizeable share of one. If it fills, the cards go — they are one fetch
     * away from being back — and the queue is written again into the room that
     * frees. Losing cards is a slower stream; losing the queue is losing what
     * she wrote. */
    function writeQueue(queue) {
      const text = JSON.stringify(queue);
      try {
        storage.setItem(QUEUE, text);
        return true;
      } catch {
        try { storage.removeItem(CARDS); } catch { /* nothing else to try */ }
        try {
          storage.setItem(QUEUE, text);
          return true;
        } catch {
          return false;        // the caller must say so out loud
        }
      }
    }

    function writeCards(cards) {
      try {
        storage.setItem(CARDS, JSON.stringify(cards));
        return true;
      } catch {
        // Not worth a word on screen: the stream still draws from the server.
        return false;
      }
    }

    return {
      cards: readCards,
      queue: readQueue,

      /** The server's answer, kept for the next cold start. */
      remember(cards) {
        writeCards(Array.isArray(cards) ? cards : []);
        return this;
      },

      /* A change she has just made. Merged into whatever is already waiting for
       * this item, so ten keystrokes are one row, not ten.
       *
       * `kind` is required the first time an id is seen, because a brand new
       * item has to arrive at the server complete enough to satisfy the table:
       * `kind` is the one column with no default. Passing it later does no
       * harm — it is only ever the same value.
       *
       * **`created_at` is never invented here**, and an early version did. It
       * stamped today onto any id it had not seen before, which for an item
       * that already exists is not a default but a lie: editing a page saved in
       * August moved it to the top of the stream and reset its saved date in
       * the database. Only whoever creates an item knows when it was created,
       * so only they may pass it. */
      change(id, fields) {
        if (!id) throw new Error('a change needs an id');
        const queue = readQueue();
        const was = queue[id] || { id };
        const row = { ...was, ...fields, id, updated_at: now(), _seq: ++seq };
        queue[id] = row;
        return writeQueue(queue) ? row : null;
      },

      /* What is waiting to go, oldest change first.
       *
       * Each comes as `{ id, seq, row }`: `row` is clean and ready to upsert,
       * `seq` is how `settle` tells "this exact change went" from "she typed
       * again while it was in the air".
       *
       * Sent one at a time by the caller, not as one array: PostgREST refuses a
       * bulk upsert whose rows do not all carry the same columns, and a patch of
       * `why` and a patch of `body` never will. */
      waiting() {
        const queue = readQueue();
        return Object.values(queue)
          .sort((a, b) => (a._seq || 0) - (b._seq || 0))
          .map((row) => {
            const clean = { ...row };
            for (const key of NOT_OURS) delete clean[key];
            return { id: row.id, seq: row._seq || 0, row: clean };
          });
      },

      /* Drop what reached the server — but only if it is still the same change.
       *
       * A keystroke landing while the upsert is in the air bumps `_seq`, and
       * that row stays queued so the newer text goes next time. Without this
       * check the last thing she typed would be dropped exactly when the
       * connection was at its slowest, which is when she would least believe
       * it. */
      settle(sent) {
        const queue = readQueue();
        let dropped = 0;
        for (const { id, seq } of sent || []) {
          const row = queue[id];
          if (row && (row._seq || 0) === seq) { delete queue[id]; dropped += 1; }
        }
        if (dropped) writeQueue(queue);
        return dropped;
      },

      /** How many changes have not gone yet. The number in the top bar. */
      unsent() {
        return Object.keys(readQueue()).length;
      },

      /* What the stream should draw: the cards, with everything waiting applied
       * on top, newest first, tombstones gone.
       *
       * Anything queued under an id the cards do not have is new — saved in this
       * session, or in an earlier one with no signal — so it goes in as its own
       * entry rather than being dropped on the floor until a fetch succeeds. */
      view(cards) {
        const rows = Array.isArray(cards) ? cards : readCards();
        const queue = readQueue();
        const seen = new Set();
        const out = [];

        for (const card of rows) {
          seen.add(card.id);
          const change = queue[card.id];
          out.push(change ? { ...card, ...strip(change) } : card);
        }
        for (const row of Object.values(queue)) {
          if (!seen.has(row.id)) out.push(strip(row));
        }

        return out.filter((row) => !row.deleted).sort(byPlace);
      },

      /** Sign-out. Nothing of hers is left on a machine she has signed out of. */
      forget() {
        try { storage.removeItem(CARDS); } catch { /* already gone */ }
        try { storage.removeItem(QUEUE); } catch { /* already gone */ }
        return this;
      },
    };

    function strip(row) {
      const clean = { ...row };
      for (const key of NOT_OURS) delete clean[key];
      return clean;
    }
  }

  const api = { makeStore, editedAt, placeOf, byPlace, CARDS, QUEUE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LibraryStore = api;
}(typeof globalThis !== 'undefined' ? globalThis : this));
