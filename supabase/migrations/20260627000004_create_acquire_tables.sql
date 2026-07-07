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
  kind text not null default 'toll' check (kind = 'toll'),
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

alter table public.query_runs enable row level security;
alter table public.access_payments enable row level security;

create policy "Allow service query run writes"
  on public.query_runs for all
  to service_role
  using (true)
  with check (true);

create policy "Allow service access payment writes"
  on public.access_payments for all
  to service_role
  using (true)
  with check (true);
