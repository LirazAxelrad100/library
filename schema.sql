-- Library — database schema
-- Run once in Supabase: Project > SQL Editor > New query > paste > Run.
--
-- This goes in the SAME Supabase project as the diary, deliberately. The diary's
-- `entries` table and this `items` table sit side by side under one account, so
-- a later phase can ask "what did I save the week I wrote this?" without building
-- a bridge between two databases. That connection is the whole reason the library
-- is hosted rather than local.

-- ---------------------------------------------------------------------------
-- items — one saved thing
-- ---------------------------------------------------------------------------
create table if not exists items (
  id           text primary key,            -- made in the browser, so the same
                                            -- item keeps one id everywhere
  user_id      uuid not null default auth.uid()
               references auth.users(id) on delete cascade,

  kind         text not null
               check (kind in ('article','pdf','image','file','note','doc')),

  title        text not null default '',
  author       text,
  source_url   text,                        -- where it came from, if anywhere
  source_date  date,                         -- when it was published, not saved

  -- Two different homes for the original, and usually only one is filled in.
  -- file_path  : it stays on my disk, and this is where. Nothing is uploaded.
  -- storage_path: it was small enough to be worth having on my phone, so a copy
  --               is in Supabase Storage at this path.
  -- Both null is normal: a note has no original, and an article's original is
  -- the snapshot in `body` below.
  file_path    text,
  storage_path text,

  body         text not null default '',    -- the snapshot: Markdown for a page,
                                            -- extracted text for a PDF or image.
                                            -- This is what search and AI read,
                                            -- and what highlights anchor into.
  why          text not null default '',    -- why I saved it. The point.

  status       text not null default 'inbox'
               check (status in ('inbox','kept','archived')),

  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted      boolean not null default false   -- tombstone, so a delete on one
                                                -- device deletes on the other
);

-- Full-text search over the three things worth searching: what it is called,
-- why I kept it, and what it says.
--
-- 'simple' and not 'english' on purpose. An English stemmer mangles Hebrew, and
-- a good share of what I save is Hebrew or mixed. 'simple' only lowercases and
-- splits on word boundaries, which is correct for both languages. The cost is no
-- stemming in English — searching "running" will not find "run". Worth it.
alter table items add column if not exists fts tsvector
  generated always as (
    to_tsvector('simple',
      coalesce(title, '') || ' ' || coalesce(why, '') || ' ' || coalesce(body, ''))
  ) stored;

create index if not exists items_fts     on items using gin (fts);
create index if not exists items_updated on items (user_id, updated_at desc);
create index if not exists items_status  on items (user_id, status, created_at desc);

-- ---------------------------------------------------------------------------
-- notes — thoughts added after the save
-- ---------------------------------------------------------------------------
-- `why` is a column on the item because it is written once, at save time.
-- This is a table because thinking about something carries on afterwards.
create table if not exists notes (
  id         text primary key,
  user_id    uuid not null default auth.uid()
             references auth.users(id) on delete cascade,
  item_id    text not null references items(id) on delete cascade,
  body       text not null,
  created_at timestamptz not null default now(),
  deleted    boolean not null default false
);
create index if not exists notes_item on notes (item_id, created_at);

-- `source` says who wrote the note, and it is almost always nobody: a note with
-- no source is hers, which is every note that existed before 2026-12-26.
-- `'ai'` is a kept transcript of a conversation about a PDF, and `'summary'` is
-- the AI's summary of an article, which draws above the text and not in her
-- list. Anything that reads her notes *as hers* takes only the null ones.
--
-- It is here because she chose to keep those transcripts in the notes list
-- rather than apart from it, and the notes list is where her own thoughts live.
-- Phase 5 is meant to read her notes *as hers* — her words about a thing are
-- the groundwork for any connection it proposes — and without this column a
-- transcript is indistinguishable from something she typed. The small `AI` in
-- the margin, settled 2026-12-15 for the time line, in a second place.
alter table notes add column if not exists source text;

-- `note_id` says which text a highlight was taken out of, and it is null on
-- every highlight made before 2026-12-26: null means the item's own text, which
-- was the only thing that could be marked until then.
--
-- Her use, the day the PDF conversation shipped: she kept a transcript, came
-- back to it, and tried to mark the line that answered her question. She could
-- not — the highlighter only ever looked inside the item's body, and a note is
-- not in it. A highlight stores the words rather than a position, and goes
-- looking for them again when the page draws; without this column a mark taken
-- from a note would be hunted for in the article, never found, and silently
-- stop drawing. It would look like it had worked and then lose it.
--
-- `on delete cascade`: deleting a note takes its marks with it, as deleting an
-- item already takes everything of its own.
alter table highlights add column if not exists note_id text references notes(id) on delete cascade;
create index if not exists highlights_note on highlights (note_id);

-- ---------------------------------------------------------------------------
-- highlights — the parts of an item that mattered
-- ---------------------------------------------------------------------------
-- A highlight stores the WORDS, never a position. Character offsets break the
-- moment a page is re-extracted or a typo is fixed, and re-extraction is
-- expected; the quote itself never breaks. `prefix` and `suffix` are the ~40
-- characters either side, which is what tells two copies of the same sentence
-- apart. If the text is gone entirely the highlight simply stops drawing — the
-- row, and its note, are still here.
--
-- `note` is the point of the whole feature. The mark says "this mattered"; the
-- note says why, and that is what phase 5's AI reads when it proposes a
-- connection. A yellow mark alone is a keyword match waiting to happen.
create table if not exists highlights (
  id         text primary key,
  user_id    uuid not null default auth.uid()
             references auth.users(id) on delete cascade,
  item_id    text not null references items(id) on delete cascade,
  quote      text not null,
  prefix     text not null default '',
  suffix     text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  deleted    boolean not null default false
);
create index if not exists highlights_item on highlights (item_id, created_at);

-- ---------------------------------------------------------------------------
-- tags — light labels, never required
-- ---------------------------------------------------------------------------
-- Built, but built small. Two attempts at organising by hand (the Obsidian vault
-- and the clipper's folder rules) both went unused, so nothing here may ever be
-- compulsory: tags are suggested, never demanded, and an untagged item is normal.
create table if not exists tags (
  id      text primary key,
  user_id uuid not null default auth.uid()
          references auth.users(id) on delete cascade,
  name    text not null,
  unique (user_id, name)
);

create table if not exists item_tags (
  item_id text not null references items(id) on delete cascade,
  tag_id  text not null references tags(id)  on delete cascade,
  user_id uuid not null default auth.uid()
          references auth.users(id) on delete cascade,
  primary key (item_id, tag_id)
);

-- ---------------------------------------------------------------------------
-- links — this relates to that, and why
-- ---------------------------------------------------------------------------
-- Unused in phase 1. Created now so that when AI starts proposing connections
-- there is somewhere to put them, and so an AI guess is always a row I can
-- reject rather than a change to the item itself.
create table if not exists links (
  id         text primary key,
  user_id    uuid not null default auth.uid()
             references auth.users(id) on delete cascade,
  from_item  text not null references items(id) on delete cascade,
  to_item    text not null references items(id) on delete cascade,
  reason     text not null default '',
  made_by    text not null default 'me' check (made_by in ('me','ai')),
  accepted   boolean,                      -- null = proposed and not yet judged
  created_at timestamptz not null default now(),
  check (from_item <> to_item)
);
create index if not exists links_from on links (from_item);
create index if not exists links_to   on links (to_item);

-- ---------------------------------------------------------------------------
-- Row level security — every table, no exceptions
-- ---------------------------------------------------------------------------
-- Each row belongs to one account and is invisible to every other account.
-- Same shape as the diary's `entries` policy.
alter table items     enable row level security;
alter table notes     enable row level security;
alter table tags      enable row level security;
alter table item_tags enable row level security;
alter table links     enable row level security;
alter table highlights enable row level security;

drop policy if exists "own items" on items;
create policy "own items"     on items     for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own notes" on notes;
create policy "own notes"     on notes     for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own tags" on tags;
create policy "own tags"      on tags      for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own item_tags" on item_tags;
create policy "own item_tags" on item_tags for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own links" on links;
create policy "own links"     on links     for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own highlights" on highlights;
create policy "own highlights" on highlights for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- With "automatically expose new tables" off, the API role needs explicit access
-- on top of the RLS policies above. authenticated only, never anon — a signed-out
-- visitor must not be able to touch these tables at all.
grant usage on schema public to authenticated;
grant select, insert, update, delete on items, notes, tags, item_tags, links to authenticated;

-- ---------------------------------------------------------------------------
-- Search, as a function
-- ---------------------------------------------------------------------------
-- Called from the browser as rpc('search_items', { q: '...' }). Kept server-side
-- so the ranking rule lives in one place. security invoker means RLS still
-- applies: this can only ever return my own rows.
create or replace function search_items(q text)
returns setof items
language sql
stable
security invoker
set search_path = public
as $$
  select *
  from items
  where deleted = false
    and (
      q = ''
      or fts @@ websearch_to_tsquery('simple', q)
    )
  order by
    case when q = '' then 0
         else ts_rank(fts, websearch_to_tsquery('simple', q)) end desc,
    created_at desc
  limit 500;
$$;

grant execute on function search_items(text) to authenticated;

-- ---------------------------------------------------------------------------
-- File storage — for the small originals only
-- ---------------------------------------------------------------------------
-- Run this part too. The bucket is private; files are reached with a signed URL
-- that the signed-in browser asks for, never a public link.
insert into storage.buckets (id, name, public)
values ('originals', 'originals', false)
on conflict (id) do nothing;

-- These two had no `drop` in front of them until 2026-12-26, and `own files
-- delete` below did. So the file's claim to be safe to re-run was still false
-- six weeks after it was supposedly made true: the 2026-12-15 pass fixed the
-- six policies on her own tables and missed the two on `storage.objects`,
-- which are in a different section and were read as different kinds of thing.
-- They are not. **Any `create policy` in this file needs a `drop` above it.**
--
-- How it surfaced, and the part worth remembering: re-running the file to add
-- one column to `notes` failed here, at line ~235, and **the column was not
-- added** — the editor runs the whole script as one transaction, so an error
-- anywhere undoes everything before it. There is no such thing as a partial
-- run of this file.
drop policy if exists "own files read" on storage.objects;
create policy "own files read"   on storage.objects for select to authenticated
  using (bucket_id = 'originals' and owner = auth.uid());
drop policy if exists "own files write" on storage.objects;
create policy "own files write"  on storage.objects for insert to authenticated
  with check (bucket_id = 'originals' and owner = auth.uid());
drop policy if exists "own files delete" on storage.objects;
create policy "own files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'originals' and owner = auth.uid());


-- ---------------------------------------------------------------------------
-- Proof that it worked
-- ---------------------------------------------------------------------------
-- This runs last so the result pane shows what was actually created, instead of
-- "Success. No rows returned" — which looks the same whether everything ran or
-- nothing did. Expect seven rows: entries (the diary's) plus the six here.
select
  table_name,
  has_table_privilege('authenticated', 'public.' || table_name, 'SELECT') as api_can_read
from information_schema.tables
where table_schema = 'public'
  and table_name in ('entries', 'items', 'notes', 'tags', 'item_tags', 'links',
                     'highlights')
order by table_name;
