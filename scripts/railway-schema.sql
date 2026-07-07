create extension if not exists pgcrypto;

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  endpoint text not null,
  payer text not null,
  amount_usdc text not null,
  network text not null,
  gateway_tx text,
  raw jsonb
);

create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  amount_usdc text not null,
  destination_chain text not null,
  destination_address text not null,
  status text not null default 'submitted' check (status in ('submitted', 'confirmed', 'failed')),
  tx_hash text
);

create table if not exists public.sources (
  source_id text primary key,
  created_at timestamptz not null default now(),
  title text not null,
  abstract text not null,
  full_content text not null,
  price_usdc_atoms bigint not null check (price_usdc_atoms > 0),
  author_wallet text not null check (author_wallet ~ '^0x[0-9a-fA-F]{40}$'),
  tags text[] not null default '{}',
  source_url text,
  source_kind text not null default 'dev',
  content_sha256 text,
  extracted_at timestamptz,
  chunk_count integer not null default 0 check (chunk_count >= 0),
  embedding_model text,
  constraint sources_source_kind_check check (
    source_kind in (
      'dev',
      'article',
      'brief',
      'benchmark',
      'dataset',
      'transcript',
      'api_result',
      'security_note',
      'checklist'
    )
  )
);

create unique index if not exists sources_source_url_unique_idx
  on public.sources(source_url)
  where source_url is not null;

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

drop function if exists public.discover_sources(text, integer);

create or replace function public.discover_sources(
  query_text text,
  result_limit integer default 5
)
returns table (
  source_id text,
  title text,
  abstract text,
  source_kind text,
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
      s.source_kind,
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
    ranked.source_kind,
    ranked.tags,
    ranked.price_usdc_atoms,
    ranked.author_wallet,
    ranked.relevance_score
  from ranked
  where ranked.matches
  order by ranked.relevance_score desc, ranked.source_id asc
  limit greatest(result_limit, 0);
$$;

create table if not exists public.query_runs (
  query_id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  query text not null,
  budget_atoms bigint not null check (budget_atoms > 0),
  access_cap_atoms bigint not null check (access_cap_atoms >= 0),
  royalty_pool_atoms bigint not null check (royalty_pool_atoms >= 0),
  reserve_atoms bigint not null check (reserve_atoms >= 0),
  planned_access_spend_atoms bigint not null default 0 check (planned_access_spend_atoms >= 0),
  status text not null check (status in ('acquiring', 'complete', 'complete_with_failures', 'failed'))
);

create table if not exists public.access_payments (
  query_id text not null references public.query_runs(query_id) on delete cascade,
  source_id text not null references public.sources(source_id),
  kind text not null default 'toll' check (kind in ('toll', 'royalty')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  amount_atoms bigint not null check (amount_atoms >= 0),
  recipient_wallet text not null check (recipient_wallet ~ '^0x[0-9a-fA-F]{40}$'),
  settlement_id text,
  status text not null check (status in ('reserved', 'paid', 'failed', 'skipped')),
  error_message text,
  raw jsonb not null default '{}'::jsonb,
  primary key (query_id, source_id, kind)
);

create table if not exists public.query_syntheses (
  query_id text primary key references public.query_runs(query_id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  answer text not null,
  claims jsonb not null,
  all_quotes_verified boolean not null
);

create table if not exists public.source_contribution_weights (
  query_id text not null references public.query_runs(query_id) on delete cascade,
  source_id text not null references public.sources(source_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  verified_claim_credit_units bigint not null check (verified_claim_credit_units >= 0),
  weight text not null,
  royalty_atoms bigint not null check (royalty_atoms >= 0),
  primary key (query_id, source_id)
);

create table if not exists public.query_plan_decisions (
  query_id text not null references public.query_runs(query_id) on delete cascade,
  source_id text not null references public.sources(source_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  display_order integer not null,
  title text not null,
  abstract text not null,
  source_kind text not null default 'article' check (
    source_kind in (
      'dev',
      'article',
      'brief',
      'benchmark',
      'dataset',
      'transcript',
      'api_result',
      'security_note',
      'checklist'
    )
  ),
  tags text[] not null default '{}'::text[],
  relevance_score numeric not null check (relevance_score >= 0),
  price_atoms bigint not null check (price_atoms >= 0),
  decision text not null check (decision in ('pay', 'skip')),
  reason text not null,
  estimated_value numeric not null check (estimated_value >= 0),
  max_worth_paying_atoms bigint not null check (max_worth_paying_atoms >= 0),
  primary key (query_id, source_id)
);

create table if not exists public.creator_withdrawals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  creator_wallet text not null check (creator_wallet ~ '^0x[0-9a-fA-F]{40}$'),
  payout_wallet text not null check (payout_wallet ~ '^0x[0-9a-fA-F]{40}$'),
  amount_atoms bigint not null check (amount_atoms > 0),
  amount_usdc text not null,
  source_chain text not null default 'arcTestnet',
  destination_chain text not null default 'arcTestnet',
  tx_hash text,
  status text not null default 'submitted' check (status in ('submitted', 'confirmed', 'failed')),
  raw jsonb not null default '{}'::jsonb
);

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

create table if not exists public.creator_profiles (
  wallet text primary key check (wallet ~ '^0x[0-9a-fA-F]{40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  display_name text not null,
  website_url text,
  social_handle text,
  bio text,
  last_signed_message text,
  last_signature text
);

alter table public.sources
  drop constraint if exists sources_source_kind_check;

alter table public.sources
  add constraint sources_source_kind_check
  check (
    source_kind in (
      'dev',
      'article',
      'brief',
      'benchmark',
      'dataset',
      'transcript',
      'api_result',
      'security_note',
      'checklist'
    )
  );

alter table public.query_plan_decisions
  add column if not exists source_kind text not null default 'article';

alter table public.query_plan_decisions
  drop constraint if exists query_plan_decisions_source_kind_check;

alter table public.query_plan_decisions
  add constraint query_plan_decisions_source_kind_check
  check (
    source_kind in (
      'dev',
      'article',
      'brief',
      'benchmark',
      'dataset',
      'transcript',
      'api_result',
      'security_note',
      'checklist'
    )
  );
