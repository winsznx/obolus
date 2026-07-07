-- sources: one-row Obolus registry for Increment 1
create table public.sources (
  source_id text primary key,
  created_at timestamptz not null default now(),
  title text not null,
  abstract text not null,
  full_content text not null,
  price_usdc_atoms bigint not null check (price_usdc_atoms > 0),
  author_wallet text not null check (author_wallet ~ '^0x[0-9a-fA-F]{40}$')
);

alter table public.sources enable row level security;

create policy "Allow public source reads"
  on public.sources for select
  using (true);

create policy "Allow service source writes"
  on public.sources for all
  to service_role
  using (true)
  with check (true);
