drop function if exists public.discover_sources(text, integer);

create or replace function public.discover_sources(
  query_text text,
  result_limit integer default 5
)
returns table (
  source_id text,
  title text,
  abstract text,
  tags text[],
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
      s.tags,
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
    ranked.tags,
    ranked.price_usdc_atoms,
    ranked.author_wallet,
    ranked.relevance_score
  from ranked
  where ranked.matches
  order by ranked.relevance_score desc, ranked.source_id asc
  limit greatest(result_limit, 0);
$$;
