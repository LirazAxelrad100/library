-- The three items hidden before Delete meant it (2026-12-17)
--
-- Until today Delete set `deleted = true` and the row stayed in the table.
-- Delete now really deletes, which was her decision: *"if i delete something
-- let it go, remove it for the db, gone forever."*
--
-- The rows hidden under the old rule are still there. This takes them out.
-- Their tags and highlights go with them through `on delete cascade`.
--
-- **Read the list first.** Run the select on its own, look at what it names,
-- and only then run the delete. There is no undo.

-- 1. What is about to go.
select id, title, created_at
from items
where deleted = true
order by created_at;

-- 2. Take them out. Supabase will show its "Potential issue detected" dialog;
--    the statement does not run until you press Run query in it.
delete from items where deleted = true;

-- 3. What is left.
select count(*) as items_now from items;
