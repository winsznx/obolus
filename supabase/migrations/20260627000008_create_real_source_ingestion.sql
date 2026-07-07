alter table public.sources
  add column if not exists source_url text,
  add column if not exists source_kind text not null default 'dev',
  add column if not exists content_sha256 text,
  add column if not exists extracted_at timestamptz,
  add column if not exists chunk_count integer not null default 0 check (chunk_count >= 0),
  add column if not exists embedding_model text;

alter table public.sources
  drop constraint if exists sources_source_kind_check;

alter table public.sources
  add constraint sources_source_kind_check
  check (source_kind in ('dev', 'article'));

create unique index if not exists sources_source_url_unique_idx
  on public.sources(source_url)
  where source_url is not null;

create table if not exists public.source_chunks (
  source_id text not null references public.sources(source_id) on delete cascade,
  chunk_index integer not null check (chunk_index >= 0),
  created_at timestamptz not null default now(),
  content text not null,
  content_chars integer not null check (content_chars > 0),
  embedding jsonb not null check (jsonb_typeof(embedding) = 'array'),
  embedding_model text not null,
  content_tsv tsvector generated always as (to_tsvector('english', content)) stored,
  primary key (source_id, chunk_index)
);

create index if not exists source_chunks_source_idx
  on public.source_chunks(source_id, chunk_index);

create index if not exists source_chunks_content_tsv_idx
  on public.source_chunks
  using gin (content_tsv);

alter table public.source_chunks enable row level security;

drop policy if exists "Allow service source chunk writes" on public.source_chunks;

create policy "Allow service source chunk writes"
  on public.source_chunks for all
  to service_role
  using (true)
  with check (true);
