-- Taking the AI's 111 notes out of the library
-- =============================================================================
-- Her words, 2026-12-16: "as we are spending a lot of time on those ai notes,
-- let's drop them, remove them for now, and get the essence of the product
-- working properly."
--
-- They are hidden, not destroyed. `deleted = true` is the same tombstone the
-- app's own Delete sets: the rows stay, nothing else is touched, and the last
-- statement here brings them all back. Nothing is written in a way that would
-- need the import to run again — there is no importer any more.
--
-- Supabase > SQL Editor > New query > paste > Run. A "Potential issue
-- detected" dialog appears because the word delete is in the file; nothing
-- happens until you click "Run query" in it.

-- ---------------------------------------------------------------------------
-- 1. Look first. Expect 111 and 0.

select
  (select count(*) from items i
     join item_tags it on it.item_id = i.id
     join tags t on t.id = it.tag_id
    where t.name = 'claude-written' and i.deleted = false)  as ai_notes_showing,
  (select count(*) from items i
     join item_tags it on it.item_id = i.id
     join tags t on t.id = it.tag_id
    where t.name = 'claude-written' and i.deleted = true)   as ai_notes_already_hidden;


-- ---------------------------------------------------------------------------
-- 2. Hide them.

update items set deleted = true
where id in (
  select it.item_id from item_tags it
  join tags t on t.id = it.tag_id
  where t.name = 'claude-written'
);

-- Check: the second number should now be 111 and the first 0.
select
  (select count(*) from items where deleted = false) as showing,
  (select count(*) from items where deleted = true)  as hidden;


-- ---------------------------------------------------------------------------
-- 3. To bring them back, whenever.
--
-- The two items she deleted herself in phase 1, on purpose, as tests, are
-- hidden too and must stay that way — so this un-hides only the tagged ones,
-- not everything.

-- update items set deleted = false
-- where id in (
--   select it.item_id from item_tags it
--   join tags t on t.id = it.tag_id
--   where t.name = 'claude-written'
-- );


-- ---------------------------------------------------------------------------
-- What goes quiet with them, and what does not.
--
-- The 1,051 connections were built from these notes' [[wiki links]], so most
-- of "Links to" and "Linked from" disappears from view while they are hidden.
-- The `links` rows themselves are untouched and come back with the notes.
--
-- Her own 121 saved pages, their tags, her highlights and her thoughts are not
-- touched by any statement here.
