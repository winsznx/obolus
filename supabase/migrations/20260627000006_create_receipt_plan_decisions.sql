create table if not exists public.query_plan_decisions (
  query_id text not null references public.query_runs(query_id) on delete cascade,
  source_id text not null references public.sources(source_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  display_order integer not null,
  title text not null,
  abstract text not null,
  tags text[] not null default '{}'::text[],
  relevance_score numeric not null check (relevance_score >= 0),
  price_atoms bigint not null check (price_atoms >= 0),
  decision text not null check (decision in ('pay', 'skip')),
  reason text not null,
  estimated_value numeric not null check (estimated_value >= 0),
  max_worth_paying_atoms bigint not null check (max_worth_paying_atoms >= 0),
  primary key (query_id, source_id)
);

alter table public.query_plan_decisions enable row level security;

create policy "Allow service query plan decision writes"
  on public.query_plan_decisions for all
  to service_role
  using (true)
  with check (true);
