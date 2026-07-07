alter table public.access_payments
  drop constraint if exists access_payments_kind_check;

alter table public.access_payments
  add constraint access_payments_kind_check
  check (kind in ('toll', 'royalty'));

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

alter table public.query_syntheses enable row level security;
alter table public.source_contribution_weights enable row level security;

create policy "Allow service query synthesis writes"
  on public.query_syntheses for all
  to service_role
  using (true)
  with check (true);

create policy "Allow service contribution weight writes"
  on public.source_contribution_weights for all
  to service_role
  using (true)
  with check (true);
