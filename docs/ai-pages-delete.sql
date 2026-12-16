-- Delete the AI's pages for good — 2026-12-16
--
-- Her decision, after a month of the vault's leftovers getting in the way:
-- "the importing part is done. we only need to keep the clippings. not the
-- wiki links, not the ai pages, not the ai connections. delete them."
--
-- THIS IS NOT THE SOFT DELETE. The rows go. `docs/ai-notes-out.sql` only set
-- `deleted = true` and could be undone in one statement; after this file there
-- is nothing to undo. The pages themselves still exist in the Obsidian vault
-- on disk, which the import never wrote to, so they are not gone from the
-- world — only from the library.
--
-- What goes with them, by `on delete cascade` in schema.sql: their rows in
-- `links` (both ends), `item_tags`, `notes` and `highlights`. The 121
-- clippings are untouched, and so is everything saved through the app.
--
-- Run the blocks one at a time and read each result before going on.
-- Supabase shows "Potential issue detected" for anything containing `delete`;
-- the script does not run until you press Run query in that dialog.

-- 1 ---------------------------------------------------------------- look first
-- Expect: ai_pages 111, clippings 121, links_now 1051.
select
  (select count(*) from items i
     join item_tags it on it.item_id = i.id
     join tags t on t.id = it.tag_id
    where t.name = 'claude-written')                        as ai_pages,
  (select count(*) from items i
    where not exists (select 1 from item_tags it
                        join tags t on t.id = it.tag_id
                       where it.item_id = i.id and t.name = 'claude-written')) as everything_else,
  (select count(*) from links)                              as links_now,
  (select count(*) from highlights)                         as highlights_now;

-- 2 ------------------------------------------------------------------ the delete
-- Removes only items carrying `claude-written`. Nothing else is named.
delete from items
 where id in (select it.item_id
                from item_tags it
                join tags t on t.id = it.tag_id
               where t.name = 'claude-written');

-- 3 ------------------------------------------------- tags left labelling nothing
-- `claude-written` itself goes here, along with any tag that only ever sat on
-- an AI page. A tag still on a clipping is kept.
delete from tags t
 where not exists (select 1 from item_tags it where it.tag_id = t.id);

-- 4 ------------------------------------------------------------------- check it
-- Expect: items 121 or so, ai_pages 0, links 0.
-- If `links` is not 0, what is left are connections between two clippings —
-- her own, not the AI's. Look at them before deciding; do not delete blind.
select
  (select count(*) from items)                              as items,
  (select count(*) from items where deleted)                as hidden,
  (select count(*) from tags)                               as tags,
  (select count(*) from links)                              as links,
  (select count(*) from highlights)                         as highlights;

-- 5 ------------------------------------------- only if step 4 left links behind
-- select i.title as from_title, j.title as to_title
--   from links l join items i on i.id = l.from_item
--                join items j on j.id = l.to_item;
-- delete from links;

-- ---------------------------------------------------------------- run, and done
-- Run for real 2026-12-16. Step 4 reported:
--   items 126, hidden 3, tags 8, links 0, highlights 1.
-- 237 − 111 = 126, which is her 121 clippings plus the 5 saved through the app.
-- links 0 confirms every connection came from the AI's pages, as expected.
-- tags fell 215 -> 8: the rest only ever labelled an AI page and were cleared
-- by step 3.
--
-- `docs/ai-notes-out.sql` was deleted with this run — it set `deleted = true`
-- and offered to undo it, and there is nothing left for it to restore.
