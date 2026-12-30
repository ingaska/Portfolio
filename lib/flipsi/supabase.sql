-- Λέξις prototype: the sync store on Supabase (server/core/backend-supabase.ts).
-- Run once in the Supabase SQL editor. Row-level security is on with no
-- policies, so only the service-role key used by the server can read or write.

create table if not exists lexis_settings (
  owner       text        not null,
  key         text        not null,
  value       jsonb       not null,
  updated_at  timestamptz not null default now(),
  primary key (owner, key)
);

create table if not exists lexis_cards (
  id               text     not null,       -- the Greek word, so two people can have the same one
  owner            text     not null,
  folder           text     not null default 'recent',
  greek            text     not null,
  article          text,
  translation      text     not null,
  transliteration  text     not null default '',
  sentence         text     not null default '',
  grammar_note     text     not null default '',
  tag              text     not null default 'other',
  subject          text,
  picture          text,                 -- URL of a file in the Storage bucket lexis-pictures
  tile             text,
  created_at       bigint   not null,    -- ms since the epoch
  due_at           bigint   not null,
  interval_days    integer  not null default 1,
  ease             real     not null default 2.5,
  repetitions      integer  not null default 0,
  primary key (owner, id)
);

create index if not exists lexis_cards_owner on lexis_cards (owner, created_at desc);

-- The people with an invite code (server/core/accounts.ts). Only the code's hash is kept.
create table if not exists lexis_accounts (
  owner       text     primary key,
  code_hash   text     not null unique,
  name        text     not null,
  gems        integer  not null check (gems >= 0),
  closed      boolean  not null default false,
  created_at  bigint   not null,
  joined_at   bigint
);

alter table lexis_accounts enable row level security;
alter table lexis_settings enable row level security;
alter table lexis_cards    enable row level security;

-- The card pictures: files anyone with the address can read and only the
-- service-role key can write. The server makes this bucket by itself with the
-- first picture; it is here so a new project is complete from the start.
insert into storage.buckets (id, name, public)
values ('lexis-pictures', 'lexis-pictures', true)
on conflict (id) do nothing;
