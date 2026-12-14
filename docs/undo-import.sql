-- Undoing a vault import
-- =============================================================================
-- Every item that came from the Obsidian vault has an id beginning `vault-`,
-- and every connection built from a [[wiki link]] has one beginning `link-`.
-- That is what makes this possible: the import can be taken back out in one
-- statement, without touching anything saved by hand.
--
-- Supabase > SQL Editor > New query > paste > Run, then click "Run query"
-- again in the "Potential issue detected" dialog. It always shows that dialog
-- for a delete; nothing happens until you confirm it.

-- First look, and change nothing. Expect one row per folder you imported.
select
  case
    when file_path like '%/WIKI/%'            then 'WIKI'
    when file_path like '%/shebuilld-seeds/%' then 'shebuilld-seeds'
    when file_path like '%/raw/%'             then 'raw'
    else '(other)'
  end as folder,
  count(*) as items
from items
where id like 'vault-%'
group by 1
order by 2 desc;


-- Then, only if you want it all gone. Tags, connections and any later thoughts
-- attached to these items go with them, because the foreign keys cascade.
-- Anything you saved by hand has a different kind of id and is not touched.

-- delete from items where id like 'vault-%';


-- To take back one folder only, say the hackathon seeds:

-- delete from items where id like 'vault-%' and file_path like '%/shebuilld-seeds/%';


-- Re-running the import afterwards brings them back, with the same ids.
