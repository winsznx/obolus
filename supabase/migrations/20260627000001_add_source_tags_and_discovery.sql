alter table public.sources
  add column if not exists tags text[] not null default '{}';

create or replace function public.source_metadata_vector(
  source_title text,
  source_abstract text,
  source_tags text[]
)
returns tsvector
language sql
immutable
as $$
  select
    setweight(to_tsvector('english', coalesce(source_title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(source_abstract, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(array_to_string(source_tags, ' '), '')), 'A');
$$;

create index if not exists sources_metadata_fts_idx
  on public.sources
  using gin (public.source_metadata_vector(title, abstract, tags));

create or replace function public.discover_sources(
  query_text text,
  result_limit integer default 5
)
returns table (
  source_id text,
  title text,
  abstract text,
  price_usdc_atoms bigint,
  author_wallet text,
  relevance_score real
)
language sql
stable
as $$
  with search as (
    select websearch_to_tsquery(
      'english',
      regexp_replace(trim(query_text), '\s+', ' OR ', 'g')
    ) as q
  ),
  ranked as (
    select
      s.source_id,
      s.title,
      s.abstract,
      s.price_usdc_atoms,
      s.author_wallet,
      ts_rank_cd(
        public.source_metadata_vector(s.title, s.abstract, s.tags),
        search.q
      ) as relevance_score,
      public.source_metadata_vector(s.title, s.abstract, s.tags) @@ search.q as matches
    from public.sources s
    cross join search
  )
  select
    ranked.source_id,
    ranked.title,
    ranked.abstract,
    ranked.price_usdc_atoms,
    ranked.author_wallet,
    ranked.relevance_score
  from ranked
  where ranked.matches
  order by ranked.relevance_score desc, ranked.source_id asc
  limit greatest(result_limit, 0);
$$;
